// formsam — Shop-Server: Statik + Pricing + Warenkorb-Checkout + Rechnungen + Admin + PayPal + Rechtsseiten + Widerruf
// Start: node server.js   →   http://<host>:4488   (Admin: /admin — bei einer Neuinstallation steht ein zufälliges Admin-Passwort einmal im Protokoll)
import http from 'node:http';
import * as zlib from 'node:zlib';   // Auslieferung: gzip 9 und (falls vorhanden) Brotli 11 einmal packen, siehe gepackt()
import { createReadStream, existsSync, statSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { mkdir, writeFile, readdir, readFile, rm, rename, stat, statfs, link } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { produktHinweise, BESCHAFFENHEIT_FASSUNG, BESCHAFFENHEIT_LAMPE_FASSUNG, beschaffenheitNoetig, HINWEIS } from './lib/produkthinweise.js';
import crypto from 'node:crypto';
import { createMailer, baseUrlFor, mailSettings, addressList, keepStoredPass } from './lib/mailer.js';
import { orderConfirmation, orderStatus, statusMailAllowed, STATUS_MAIL, welcome, passwordReset, adminNewOrder, customMessage, surchargeList, surchargeText, aktionText,
  aktionSummary, aktionScopeLabel, orderAktionen, setRabattZeilen, reklamationMail, REKLA_STATUS, REKLA_ART, REKLA_PHASES, RIM_LABELS,
  widerrufEingang, adminWiderruf, adminAnfrage, lieferzeitText, bestellLieferzeitText, fristBeginnKurz, emailBestaetigung, VERIFY_TAGE, adminPaypalKasse, zahlungserinnerung, passwortGeaendert, ZAHLUNGSFRIST_TAGE,
  adminEinladung, EINLADUNG_STUNDEN, adminZielGeaendert, paypalPrueft, PAYPAL_PRUEFT_ADMIN, adminPaypalUnklar } from './lib/mail-templates.js';
import { isEmail, emailLokalFehler, ohneFinish, kontoName, kontoAdresse, pruefeKonfig, pruefePositionen, KONFIG_LABEL } from './lib/eingaben.js';
// Preisregel der Kasse (reine Rechnung ohne DOM) — der Server nimmt sie für den 30-Tage-Bezugspreis der Belege (aktionsBezug)
import * as preisRegel from './public/js/pricing.js';
// Entwürfe-Galerie (Abschnitt „Entwürfe-Galerie“): Vergleichsregel wie im Browser, Hilfen, Startbestand aus der Formenwelt, Mails
import { galerieSig, formSig, KONF_STANDARD } from './public/js/galerie-regel.js';
import * as galerieLib from './lib/galerie.js';
import { STUDIO_DESIGNS, designImage } from './public/js/studio-designs.js';
import { adminGalerieEintrag, galerieEntscheidung } from './lib/mail-templates.js';
import { chmodSync } from 'node:fs';   // Dateirechte der Bestandsordner (unten bei process.umask)
// Empfehlungsprogramm „Empfehlen & verdienen“: Regeln (Provision, Status, Codes) und Mails — siehe Abschnitt „Empfehlungsprogramm“ unten
import * as empf from './lib/empfehlung.js';
// Desktop-Startseite (Neugestaltung ab 701 px): Social-Links, Kontakt, Kundenstimmen, Siegel/Presse, Sets, beworbener Code — settings.startseite
import * as startseiteLib from './lib/startseite.js';
// Desktop-Startseite, Team designs: eigene Seiten /uhren („Coming soon“) und /faq im Startseiten-Look (Abschnitt „Seiten Uhren und FAQ“)
import * as seitenLib from './lib/seiten.js';
import { lampenSeite } from './lib/lampen-seite.js';
// Produktseiten /vasen, /vasen/<slug>, /sets/<slug> (Abschnitt „Produktseiten“); Maße im Hintergrund-Thread (lib/vasen-masse-worker.js)
import * as produktLib from './lib/produktseiten.js';
// Lampenschirm als Produkt ('lampe'): Preis, Gewicht und Beschriftung aus der Konfiguration — dieselbe Datei wie im Browser
import { lampenPreis, lampenPreisLaden, lampenPreisPruefen, lampenKleinste, lampenText, lampenTitel, lampenMasse, lampenDetails, LAMPEN_OBERFLAECHEN, LAMPEN_HINWEIS_KURZ, LAMPEN_LED_WATT,
  LAMPEN_PREIS_VORGABE } from './public/js/lampen-produkt.js';
import { Worker } from 'node:worker_threads';
// Finanzen (Admin → 📈 Financial Deep Dive): P&L je Position und Zeitraum, Kostensätze settings.finanzen, CSV — siehe Abschnitt „Finanzen“ unten
import * as finanzLib from './lib/finanzen.js';
import { adminEmpfehlungAuszahlung, empfehlungGuthaben, empfehlungFreigeschaltet, empfehlungFreischaltungBeendet } from './lib/mail-templates.js';
import { AsyncLocalStorage } from 'node:async_hooks';   // je Anfrage: angemeldeter Admin-Benutzer (Historie „wer“)
import { registrierungPruefen, anmeldungPruefen, registrierungsOptionen, anmeldeOptionen, WebAuthnFehler } from './lib/webauthn.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, 'public');
// ORDERS_DIR/DATA_DIR: abgeschottete Testinstanz (z. B. PORT=4490 DATA_DIR=tmp-tests/sandbox/data ORDERS_DIR=tmp-tests/sandbox/orders)
const ORDERS = path.resolve(process.env.ORDERS_DIR || path.join(__dirname, 'orders'));
const DATA = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const PORT = process.env.PORT || 4488;
// HOST=127.0.0.1 hinter einem Reverse-Proxy (Produktivserver: nginx mit HTTPS) — der Shop-Port ist dann nicht von außen erreichbar
const HOST = process.env.HOST || '0.0.0.0';
const SERVER_STARTED = new Date().toISOString();
// Dateirechte: alles, was der Shop anlegt (data/: Einstellungen mit Passwörtern, Konten, Sitzungen; orders/: Kundendaten), nur für
// den Dienst-Benutzer — Dateien 0600, Ordner 0700.
process.umask(0o077);
// Bestand (Installationen von vor der umask): nur die Ordner data/, data/thumbs und orders/ selbst auf 0700 — die Dateien darin
// bleiben unverändert (kein rekursives chmod), sind für andere Benutzer aber nicht mehr erreichbar. Fehlt ein Ordner, legt der
// Shop ihn später ohnehin mit 0700 an; lässt er sich nicht ändern (anderer Eigentümer), steht ein Hinweis im Protokoll.
for (const dir of [DATA, path.join(DATA, 'thumbs'), ORDERS]) {
  try {
    const st = statSync(dir);
    if (!st.isDirectory() || !(st.mode & 0o077)) continue;
    chmodSync(dir, st.mode & 0o700);
    console.log(`Dateirechte: ${dir} nur noch für den Dienst-Benutzer (vorher ${(st.mode & 0o777).toString(8)}, jetzt ${(st.mode & 0o700).toString(8)})`);
  } catch (err) {
    if (err?.code !== 'ENOENT') console.error(`Dateirechte: ${dir} ließ sich nicht einschränken (${err?.code || err?.message}) — bitte von Hand: chmod 700 ${dir}`);
  }
}
const MAX_JSON = 4 * 1024 * 1024;      // Checkout-JSON (ohne Modelle)
// pro Modell-Datei: größte bestellbare Konfiguration 126,5 MB (gehämmert, 220 mm, Breite 115 %, Tiefe 1,6, Wulstrand, Gravur 12 mm
// „Anna & Tom“ in Marcellus — gemessen mit buildModel wie im Browser) + 50 % Reserve; nginx: client_max_body_size 200m
const MAX_STL = 190 * 1000 * 1000;

// ---------------------------------------------------------------------------
// Hooks — werden im Abschnitt „E-Mail-Versand“ (unten) mit den Mail-Aktionen befüllt.
// Aufrufe sind immer in try/catch gekapselt: ein Hook darf keinen Request scheitern lassen.
// ---------------------------------------------------------------------------
export const hooks = {
  orderCompleted: async (order) => {},
  statusChanged: async (order, prevStatus, opts) => {},
  reklamation: async (order, phase, opts) => {},
  userRegistered: async (user) => {},
  widerruf: async (widerruf) => {},
  anfrage: async (anfrage) => {},
};
async function runHook(name, ...args) {
  try { await hooks[name]?.(...args); } catch (err) { console.error(`Hook ${name} fehlgeschlagen:`, err?.message || err); }
}

// ---------------------------------------------------------------------------
// Bestellstatus-Modell
// ---------------------------------------------------------------------------
const STATUSES = ['neu', 'bezahlt', 'im-druck', 'gedruckt', 'versendet', 'abgeschlossen', 'storniert'];
const STATUS_LABELS = {
  neu: 'Neu', bezahlt: 'Bezahlt', 'im-druck': 'Im Druck', gedruckt: 'Gedruckt',
  versendet: 'Versendet', abgeschlossen: 'Abgeschlossen', storniert: 'Storniert',
};
const CARRIERS = ['dhl', 'hermes', 'dpd', 'gls', 'post', 'sonstige', ''];
const CARRIER_LABELS = { dhl: 'DHL', hermes: 'Hermes', dpd: 'DPD', gls: 'GLS', post: 'Deutsche Post', sonstige: 'Sonstige', '': '' };
const PRINT_STATES = ['offen', 'druckt', 'fertig'];

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2', '.stl': 'model/stl', '.3mf': 'model/3mf', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.hdr': 'application/octet-stream',
  '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
};

// ---------------------------------------------------------------------------
// Einstellungen (data/settings.json) — Preise, Rabatte, Firma, PayPal, Admin
// ---------------------------------------------------------------------------
const SETTINGS_FILE = path.join(DATA, 'settings.json');
// Aufpreise: bekannte Muster-Keys (Spiegel von geometry.js PATTERNS) — unbekannte Keys werden verworfen
const MUSTER_KEYS = ['glatt', 'rippen', 'wellen', 'lamellen', 'zickzack', 'querwellen', 'gehaemmert', 'skelett', 'koralle'];
/** Betrag in € ≥ 0 auf 2 Nachkommastellen — Strings werden gewandelt, Unsinn/negativ wird 0 */
const euro = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
/** Muster-Aufpreise (Key → €): nur bekannte Muster, Zahlen ≥ 0 */
function sanitizeMuster(m) {
  const out = {};
  if (m && typeof m === 'object') for (const k of MUSTER_KEYS) if (m[k] !== undefined) out[k] = euro(m[k]);
  return out;
}

// ---------------------------------------------------------------------------
// Aktionen (settings.aktionen): zeitlich begrenzte Prozent-Rabatte auf den Stückpreis (Normalpreis → Aktionspreis; als Streichpreis
//   zeigt der Shop den niedrigsten Preis der letzten 30 Tage — siehe „Preis-Historie“ unten und pricing.js referenzpreis()).
//   { id 'ak-…', name ≤ 60, prozent 1–90 (ganz), start/ende ISO-UTC (ende > start), produkte 'alle'|'eierbecher'|'vase',
//     muster [Muster-Keys] (leer = alle Oberflächen; „nur Gehämmert“ = ['gehaemmert']),
//     mengenrabatt (true = Mengenrabatt zusätzlich, false = entfällt während der Aktion), hinweis ≤ 120, aktiv }
//   Ausgewertet wird ausschließlich zur Laufzeit (kein Cron): aktiveAktionen(now) = alle mit aktiv && start ≤ now < ende,
//   sortiert nach Prozent absteigend (Gleichstand: engerer Geltungsbereich zuerst, dann frühere Startzeit). Mehrere Aktionen
//   dürfen gleichzeitig laufen; je Position gilt die erste passende (aktionFuer: Produkt + Oberfläche, fehlendes Muster = glatt).
//   Der Client rechnet dieselbe Formel (pricing.js), der Server ist beim Checkout die Wahrheit.
// ---------------------------------------------------------------------------
const AKTION_PRODUKTE = ['alle', 'eierbecher', 'vase'];
const newAktionId = () => `ak-${Date.now().toString(36)}${crypto.randomInt(1296).toString(36).padStart(2, '0')}`;
/** ISO-Zeitpunkt (UTC) aus String/Zahl — null, wenn nicht parsebar */
function isoDate(v) {
  if (v === undefined || v === null || v === '') return null;
  const t = typeof v === 'number' ? v : Date.parse(String(v));
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}
/**
 * Oberflächen einer Aktion: nur bekannte Muster-Keys, ohne Duplikate, in der Reihenfolge von MUSTER_KEYS.
 * Leer = alle Oberflächen; sind alle neun gewählt, wird ebenfalls [] gespeichert. Ein einzelner String zählt als ein Key.
 */
function sanitizeAktionMuster(v) {
  const raw = Array.isArray(v) ? v : (typeof v === 'string' && v.trim() ? v.split(',') : []);
  const set = new Set(raw.map((k) => String(k ?? '').trim()).filter((k) => MUSTER_KEYS.includes(k)));
  return set.size >= MUSTER_KEYS.length ? [] : MUSTER_KEYS.filter((k) => set.has(k));
}
/** Eine Aktion prüfen und normalisieren (unbekannte Felder fallen weg) — wirft httpError(400) mit lesbarer Meldung */
function sanitizeAktion(a, i = 0) {
  const pos = `Aktion ${i + 1}`;
  if (!a || typeof a !== 'object' || Array.isArray(a)) throw httpError(400, `${pos}: ungültiges Format`);
  const name = clipText(a.name, 60);
  if (!name) throw httpError(400, `${pos}: bitte einen Namen angeben`);
  const prozent = Math.round(Number(a.prozent));
  if (!Number.isFinite(prozent) || prozent < 1 || prozent > 90) throw httpError(400, `Aktion „${name}“: Prozent muss eine ganze Zahl zwischen 1 und 90 sein`);
  const start = isoDate(a.start), ende = isoDate(a.ende);
  if (!start || !ende) throw httpError(400, `Aktion „${name}“: Start und Ende müssen gültige Zeitpunkte sein`);
  if (Date.parse(ende) <= Date.parse(start)) throw httpError(400, `Aktion „${name}“: das Ende muss nach dem Start liegen`);
  const produkte = a.produkte === undefined || a.produkte === null || a.produkte === '' ? 'alle' : a.produkte;
  if (!AKTION_PRODUKTE.includes(produkte)) throw httpError(400, `Aktion „${name}“: Produkte muss „alle“, „eierbecher“ oder „vase“ sein`);
  const id = /^[A-Za-z0-9_-]{1,40}$/.test(String(a.id ?? '')) ? String(a.id) : newAktionId();
  return { id, name, prozent, start, ende, produkte, muster: sanitizeAktionMuster(a.muster), mengenrabatt: !!a.mengenrabatt, hinweis: clipText(a.hinweis, 120), aktiv: !!a.aktiv };
}
/** Liste sanieren: streng (400 beim ersten Fehler — Admin-Patch) oder nachsichtig (kaputte Einträge verwerfen — beim Laden) */
function sanitizeAktionen(list, { lenient = false } = {}) {
  if (!Array.isArray(list)) { if (lenient) return []; throw httpError(400, 'Aktionen: Liste erwartet'); }
  if (list.length > 50 && !lenient) throw httpError(400, 'Aktionen: höchstens 50 Einträge');
  const out = [], ids = new Set();
  list.slice(0, 50).forEach((a, i) => {
    let ak;
    try { ak = sanitizeAktion(a, i); } catch (err) { if (!lenient) throw err; console.warn(`⚠️  ${err.message} – Eintrag verworfen`); return; }
    while (ids.has(ak.id)) ak.id = newAktionId();   // doppelte IDs (kopierter Eintrag) → neue ID
    ids.add(ak.id);
    out.push(ak);
  });
  return out;
}
/** Größe des Geltungsbereichs (Produkte × Oberflächen) — kleiner = enger; entscheidet die Reihenfolge bei gleichem Prozentsatz */
const aktionScopeSize = (a) => (a.produkte === 'alle' ? 2 : 1) * (a.muster?.length ? a.muster.length : MUSTER_KEYS.length);
/**
 * Alle gerade laufenden Aktionen (aktiv && start ≤ now < ende), sortiert nach Prozent absteigend —
 * bei Gleichstand engerer Geltungsbereich zuerst, dann frühere Startzeit. Für eine Position gilt die erste passende (aktionFuer).
 */
function aktiveAktionen(now = Date.now()) {
  return (settings.aktionen || [])
    .filter((a) => a?.aktiv && Date.parse(a.start) <= now && now < Date.parse(a.ende))
    .sort((x, y) => y.prozent - x.prozent || aktionScopeSize(x) - aktionScopeSize(y) || Date.parse(x.start) - Date.parse(y.start));
}
/** Die primäre laufende Aktion (erste der Liste), sonst null — für Übersicht und Kompatibilität (aktion-Feld) */
const aktiveAktion = (now = Date.now()) => aktiveAktionen(now)[0] || null;
/**
 * Erste Aktion der Liste, die für eine Position gilt: Produkt passt (produkte 'alle' oder genau item.product) und die
 * Oberfläche passt (muster leer = alle, sonst muss config.pattern enthalten sein; fehlendes Muster zählt als 'glatt'). Sonst null.
 */
function aktionFuer(item, liste = aktiveAktionen()) {
  if (item?.product === 'lampe') return null;   // Lampenschirme nehmen an Aktionen nicht teil (pricing.js aktionMatches ebenso)
  const pattern = item?.config?.pattern || 'glatt';
  return liste.find((a) => (a.produkte === 'alle' || a.produkte === item?.product) && (!a.muster?.length || a.muster.includes(pattern))) || null;
}
/** Öffentliche Sicht für Shop & Countdown (/api/pricing) — ohne aktiv-Flag */
const publicAktion = (a) => (a ? { id: a.id, name: a.name, prozent: a.prozent, start: a.start, ende: a.ende, produkte: a.produkte, muster: Array.isArray(a.muster) ? a.muster : [], mengenrabatt: !!a.mengenrabatt, hinweis: a.hinweis || '' } : null);
// ---------------------------------------------------------------------------
// Produktschalter (settings.produkte): Vasen sind immer bestellbar; Eierbecher nur, wenn der Schalter an ist; Lampenschirme, solange
// er nicht aus ist (aus: /lampen bleibt offen, dort geht dann nur eine Anfrage).
// Der Schalter blendet das Produkt im Shop und im Admin aus und sperrt neue Bestellungen — alte Bestellungen,
// Designs, Listen, Preise und Geometrie bleiben unverändert, damit nichts gelöscht werden muss.
// ---------------------------------------------------------------------------
const PRODUKT_SCHALTER = ['eierbecher', 'lampe'];
const EIERBECHER_GESPERRT = 'Eierbecher sind derzeit nicht bestellbar.';
const LAMPEN_GESPERRT = 'Lampenschirme sind derzeit nicht bestellbar.';
/** { eierbecher, lampe } aus beliebiger Eingabe (Datei/Patch) — fehlt oder ungültig → Standard (Eierbecher aus, Lampenschirme an) */
function sanitizeProdukte(v) {
  const src = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  return { eierbecher: src.eierbecher === true, lampe: src.lampe !== false };
}
/** Ist das Produkt aktuell bestellbar? 'vase' immer, 'eierbecher' und 'lampe' nach Schalter, Unbekanntes nie. */
function produktAktiv(product) {
  if (product === 'vase') return true;
  if (product === 'eierbecher' || product === 'lampe') return settings?.produkte?.[product] === true;
  return false;
}
/**
 * Prüft die Zeilen einer Anfrage (Quote, PayPal, Checkout) gegen den Produktschalter:
 * Meldung (→ 400) bei gesperrtem Produkt oder unbekanntem Produkt, sonst null.
 */
function produktSperre(items) {
  for (const it of Array.isArray(items) ? items : []) {
    const product = it?.product;
    if (product === 'eierbecher' && !produktAktiv('eierbecher')) return EIERBECHER_GESPERRT;
    if (product === 'lampe' && !produktAktiv('lampe')) return LAMPEN_GESPERRT;
    if (!['vase', 'eierbecher', 'lampe'].includes(product)) return 'Unbekanntes Produkt';
  }
  return null;
}
/**
 * Farben, die der Admin aus dem Shop genommen hat („Im Shop“ aus): /api/colors liefert sie nicht mehr, der Client rechnet ihren
 * Aufpreis deshalb nicht — der Server (colorOfItem findet auch inaktive) würde ihn aber berechnen. Solche Zeilen (Körperfarbe,
 * bei Farbschrift auch die Schriftfarbe) weisen Quote, PayPal und Checkout ab (→ 400), statt anders zu rechnen als die Kasse.
 * Unbekannte Farben (nicht in den Einstellungen) bleiben wie bisher ohne Aufpreis erlaubt.
 */
function farbSperre(items) {
  for (const it of Array.isArray(items) ? items : []) {
    const c = colorOfItem(it);
    if (c && !c.active) return `Die Farbe „${c.name}“ ist derzeit nicht verfügbar – bitte wähle für dieses Design eine andere Farbe.`;
    const cfg = it?.config || {};
    // Schriftfarbe nur bei gedruckter Farbschrift (pricing.js mitFarbschrift — dieselbe Bedingung wie der Farbschrift-Aufpreis)
    if (preisRegel.mitFarbschrift(it)) {
      const t = (settings.colors || []).find((x) => x?.id === cfg.textColor);
      if (t && !t.active) return `Die Schriftfarbe „${t.name}“ ist derzeit nicht verfügbar – bitte wähle für dieses Design eine andere Schriftfarbe.`;
    }
    // Farben „auf Anfrage“ (Admin-Häkchen): im Konfigurator sichtbar, aber nicht bestellbar — dieselbe Regel wie im Browser (pricing.js)
    const anf = preisRegel.anfrageFarbeVon(it, LIEFER_FARBEN);
    if (anf) return preisRegel.anfrageMeldung(anf);
  }
  return null;
}
/** Farbauflösung für die Lieferzeit- und Anfrage-Regeln aus pricing.js (Körperfarbe wie priceItem, Schriftfarbe per ID) */
const LIEFER_FARBEN = {
  farbe: (it) => colorOfItem(it),
  schriftfarbe: (id) => (settings.colors || []).find((x) => x?.id === id) || null,
  get standard() { return lieferzeitText(settings); },
};
/** Lieferzeit einer Bestellung beim Anlegen (= längste ihrer Positionen; order.lieferzeit — Mail, Rechnung und „Erneut“ lesen sie dort) */
const lieferzeitDerZeilen = (lines) => preisRegel.bestellLieferzeit(lines, LIEFER_FARBEN).text;
/** Ist Lieferzeit b länger als a? (Obergrenze in Werktagen, bei Gleichstand die Untergrenze — wie laengereLieferzeit; ohne Zahl: nur bei anderem Text) */
function lieferzeitLaenger(a, b) {
  const sa = preisRegel.lieferzeitSpanne(a), sb = preisRegel.lieferzeitSpanne(b);
  if (!sb) return false;
  if (!sa) return String(a || '').trim() !== String(b || '').trim();
  return sb.bis > sa.bis || (sb.bis === sa.bis && sb.von > sa.von);
}
/**
 * Wertprüfung der Positionen (Quote, PayPal, Checkout; lib/eingaben.js pruefePositionen): Form, Muster, Schrift, Stil, Rand und Verlauf
 * müssen bekannt sein, Zahlen in den Grenzen der Regler, Texte begrenzt (Gravur 40, Farbname 80), colorHex nur #rrggbb, Farbe
 * (und bei Farbschrift die Schriftfarbe) muss es in den Einstellungen geben → Meldung (→ 400) oder null
 */
const positionenFehler = (items) => pruefePositionen(items, {
  farbe: colorOfItem, schriftfarbe: (id) => (settings.colors || []).find((x) => x?.id === id) || null,
});

// Kein Standard-Admin-Passwort: settings.adminKeyHash entsteht beim Start (Klartext umstellen oder zufällig erzeugen, siehe loadSettings)
const DEFAULT_SETTINGS = {
  invoicePrefix: 'RE-2026-',
  nextInvoice: 1,
  // Gutschriften (Reklamation): eigener Nummernkreis, vierstellig
  creditPrefix: 'GS-2026-',
  nextCredit: 1,
  // Eierbecher sind vorerst deaktiviert — Produktcode, Bestellungen und Designs bleiben erhalten,
  // damit das Produkt später wieder aktiviert werden kann. (Admin → System → „Eierbecher als Produkt anbieten“)
  produkte: { eierbecher: false, lampe: true },
  pricing: {
    currency: 'EUR',
    eierbecher: {
      single: 9.90, untersetzer: 4.90,
      discounts: [{ qty: 2, off: 20 }, { qty: 4, off: 35 }, { qty: 6, off: 40 }],
    },
    vase: {
      single: 24.90,
      discounts: [{ qty: 2, off: 10 }, { qty: 3, off: 15 }],
    },
    // Lampenschirme: Grundpreis + Preis je 100 g (geschätztes Gewicht) + Aufschlag der Oberfläche, mindestens der Mindestpreis
    lampe: { ...LAMPEN_PREIS_VORGABE },
    shipping: { flat: 4.90, freeFrom: 39 },
    gravur: 3.00,
    // Aufpreise je Stück: Muster (Key → €, fehlender Key = 0) und Farbschrift (zusätzlich zur Gravur)
    muster: { lamellen: 3 },
    farbschrift: 2,
    // Größenaufschlag: mehr Volumen = mehr Filament & Druckzeit.
    // relVol = (Höhe/Normalhöhe) · Breitenfaktor² ; Aufschlag nur oberhalb Normal.
    volumen: { prozent: 60, euro: 0 },
  },
  company: {
    name: 'formsam', owner: 'Julian Sendlhofer',
    street: 'Musterstraße 1', zip: '00000', city: 'Musterstadt', country: 'Deutschland',
    email: 'jsendlhofer.js@gmail.com', phone: '',
    ustId: '', wIdNr: '', steuerNr: '', kleinunternehmer: true,
    iban: 'DE00 0000 0000 0000 0000 00', bic: '', bank: '',
  },
  // Shop-Angaben für Kasse, Mails und Rechnung (Lieferzeit steht u. a. in der Bestellbestätigung)
  shop: { lieferzeit: '5–8 Werktage', liefergebiet: 'Deutschland' },
  // Angaben für die Rechtsseiten (lib/legal.js, Datenschutzerklärung): Hoster und Serverstandort je Server — bewusst ohne
  // Standardwert (Admin-Hinweis, solange leer); avVertrag = AV-Vertrag mit dem Hoster im Admin bestätigt;
  // mailVersand 'eigen' (eigener Mailserver auf dem gemieteten Server) | 'anbieter' (E-Mail-Anbieter, Name optional in mailAnbieter)
  legal: { hoster: '', serverOrt: '', avVertrag: false, mailVersand: 'anbieter', mailAnbieter: '' },
  paypal: { enabled: false, sandbox: true, clientId: '', secret: '' },
  // Wartungsmodus: Shop nur mit Zugangskennwort (hash = scrypt, secret = HMAC-Schlüssel für das Freigabe-Cookie)
  wartung: { aktiv: false, hash: '', secret: '' },
  colors: null,   // wird beim ersten Start aus content.json übernommen
  coupons: [],    // [{ code, type: 'percent'|'fixed', value, minOrder, active, note?, mitAktion }] — mitAktion: mit laufender Aktion kombinierbar
  // Aktionen (zeitlich begrenzte Prozent-Rabatte): [{ id, name, prozent, start, ende, produkte, muster, mengenrabatt, hinweis, aktiv }] — siehe sanitizeAktion()
  aktionen: [],
  // Druck-Schätzwerte je Stück bei Normalhöhe (Admin: Warteschlange, Filamentbedarf);
  // Skalierung ≈ (Höhe/Normalhöhe)^1.5. Lampenschirme rechnen mit ihrem eigenen Gewicht (lampen-produkt.js lampenGewicht/lampenDruckMinuten)
  printing: { minutesEgg: 75, minutesVase: 210, gramsEgg: 22, gramsVase: 110 },
  // E-Mail-Versand (SMTP) — wird von der E-Mail-Integration (Phase 2) genutzt
  mail: {
    enabled: false, host: '', port: 465, secure: 'ssl', user: '', pass: '',
    from: '', fromName: 'formsam', replyTo: '', adminTo: '', adminCopy: true,
    autoStatusMails: true, publicUrl: '',
  },
};

// ---------------------------------------------------------------------------
// Firma, Shop-Angaben und Rechtsangaben (settings.company / .shop / .legal): nur bekannte Felder,
// Texte ohne Steuerzeichen, getrimmt und gekürzt. Beim Laden werden fehlende Felder nur aufgefüllt (Live-Daten
// bleiben unverändert); ein Admin-Patch wird streng geprüft (400 mit lesbarer Meldung).
// ---------------------------------------------------------------------------
const COMPANY_TEXT = { name: 60, owner: 120, street: 120, zip: 10, city: 80, country: 60, email: 254, phone: 40, ustId: 20, wIdNr: 20, steuerNr: 20, iban: 42, bic: 11, bank: 80 };
const SHOP_TEXT = { lieferzeit: 60, liefergebiet: 80 };
const LEGAL_TEXT = { hoster: 200, serverOrt: 120, mailAnbieter: 120 };
const MAIL_VERSAND = ['eigen', 'anbieter'];
const plainObj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
/** Einzeiliger Text: alle Leerraum-Folgen (auch Zeilenumbrüche) → ein Leerzeichen, dann wie clipText */
const oneLine = (v, n) => clipText(String(v ?? '').replace(/\s+/g, ' '), n);
/** Nur bekannte Textfelder (Key → Maximallänge); fehlende/leere Felder → Standardwert (leer bleibt leer, wenn der Standard leer ist) */
function pickText(src, fields, defaults) {
  const out = {};
  for (const [k, max] of Object.entries(fields)) {
    const v = src[k] === undefined || src[k] === null ? '' : oneLine(src[k], max);
    out[k] = v || String(defaults[k] ?? '');
  }
  return out;
}
/**
 * Firmendaten aus einem Admin-Patch prüfen: Name/Land fallen auf „formsam“/„Deutschland“ zurück, E-Mail (wenn gesetzt) gültig,
 * USt-IdNr. „DE123456789“-Form, Wirtschafts-Identifikationsnummer „DE123456789-00001“ (§ 139c AO; eigenes Feld wIdNr — steht sie
 * im USt-IdNr.-Feld, wird sie dorthin verschoben), Steuernummer 10–13 Ziffern (mit / - Leerzeichen), IBAN über cleanIban.
 * Wirft httpError(400); liefert das vollständige company-Objekt.
 */
function sanitizeCompany(raw) {
  const src = plainObj(raw);
  const co = pickText(src, COMPANY_TEXT, { name: DEFAULT_SETTINGS.company.name, country: DEFAULT_SETTINGS.company.country });
  co.kleinunternehmer = src.kleinunternehmer === undefined ? true : !!src.kleinunternehmer;
  co.email = co.email.toLowerCase();
  if (co.email && !isEmail(co.email)) throw httpError(400, 'Firma: E-Mail-Adresse ungültig');
  co.ustId = co.ustId.toUpperCase().replace(/\s+/g, '');
  co.wIdNr = co.wIdNr.toUpperCase().replace(/\s+/g, '');
  if (/^DE\d{9}-\d{5}$/.test(co.ustId) && (!co.wIdNr || co.wIdNr === co.ustId)) { co.wIdNr = co.ustId; co.ustId = ''; }
  if (co.ustId && !/^[A-Z]{2}[0-9A-Z+*.]{2,12}$/.test(co.ustId)) throw httpError(400, 'Firma: USt-IdNr. ungültig (z. B. DE123456789)');
  if (co.wIdNr && !/^DE\d{9}-\d{5}$/.test(co.wIdNr)) throw httpError(400, 'Firma: Wirtschafts-Identifikationsnummer ungültig (DE, 9 Ziffern, Bindestrich, 5 Ziffern – z. B. DE123456789-00001)');
  const stDigits = co.steuerNr.replace(/\D/g, '').length;
  if (co.steuerNr && (!/^[0-9 /-]+$/.test(co.steuerNr) || stDigits < 10 || stDigits > 13)) throw httpError(400, 'Firma: Steuernummer ungültig (z. B. 12/345/67890)');
  const iban = cleanIban(co.iban);
  if (iban === null) throw httpError(400, 'Firma: IBAN ungültig – nur Buchstaben und Ziffern, 15–34 Zeichen, beginnt mit Länderkennung');
  co.iban = iban;
  co.bic = co.bic.toUpperCase().replace(/\s+/g, '');
  return co;
}
/** Shop-Angaben: Lieferzeit/Liefergebiet als Text, leer → Standard; stlDownload (Druckdatei-Download im Konfigurator) nur mit false aus */
const sanitizeShop = (raw) => ({ ...pickText(plainObj(raw), SHOP_TEXT, DEFAULT_SETTINGS.shop), stlDownload: plainObj(raw).stlDownload !== false });
/**
 * Rechtsangaben: Hoster, Serverstandort und Name des Mail-Anbieters als Text (leer bleibt leer — kein stiller Hoster-Standard
 * mehr), avVertrag als Boolean (nur mit Hoster; wird der Hoster geleert, ist auch die Bestätigung weg), mailVersand
 * 'eigen' | 'anbieter'. Migration älterer Einstellungen ohne die neuen Felder: ein eingetragener Hoster gilt als bestätigt
 * (der Text der Datenschutzerklärung bleibt dort gleich) — außer dem früheren stillen Standard (IONOS): den hat der alte Code
 * bei jedem Start in settings.json geschrieben, er ist also kein Eintrag und muss je Server bestätigt werden (Hinweis in
 * legalWarnings); Mailversand wie bisher 'anbieter'.
 */
const ALTER_HOSTER_STANDARD = 'IONOS SE, Elgendorfer Str. 57, 56410 Montabaur';   // wie lib/legal.js
const ALTER_LEGAL_STANDARD = { hoster: ALTER_HOSTER_STANDARD, serverOrt: 'Berlin (Deutschland)' };   // Standardwerte der älteren Fassung
/**
 * Rückweg auf eine ältere Fassung (prod-update.sh --zurueck) und erneutes Update: Die ältere Fassung kennt in settings.legal nur
 * hoster/serverOrt (leer → ihre Standardwerte) und schreibt settings.legal beim Start ohne avVertrag, mailVersand und mailAnbieter
 * neu. Diese Fassung legt die Rechtsangaben deshalb zusätzlich im eigenen Wurzelschlüssel settings.rechtsangaben ab (saveSettings,
 * den lässt die ältere Fassung stehen wie adminKeyHash) und holt sie von dort zurück, wenn settings.legal sie nicht mehr hat:
 * avVertrag nur, solange der Hoster derselbe ist (in der älteren Fassung geändert → neu bestätigen, Admin-Hinweis), Hoster und
 * Serverstandort wieder leer, wenn die ältere Fassung dort nur ihren Standard eingesetzt hat.
 */
const rechtsSpiegel = (l) => ({ hoster: l.hoster, serverOrt: l.serverOrt, avVertrag: !!l.avVertrag, mailVersand: l.mailVersand, mailAnbieter: l.mailAnbieter });
function sanitizeLegal(raw, spiegel = null) {
  let src = plainObj(raw);
  const sp = plainObj(spiegel);
  if (src.avVertrag === undefined && src.mailVersand === undefined && typeof sp.avVertrag === 'boolean') {
    src = { ...src };
    for (const k of ['hoster', 'serverOrt']) {
      if (typeof sp[k] === 'string' && sp[k] === '' && String(src[k] ?? '').trim() === ALTER_LEGAL_STANDARD[k]) src[k] = '';
    }
    if (src.mailAnbieter === undefined && typeof sp.mailAnbieter === 'string') src.mailAnbieter = sp.mailAnbieter;
    src.mailVersand = sp.mailVersand;
    src.avVertrag = sp.avVertrag && String(src.hoster ?? '').trim() === String(sp.hoster ?? '').trim();
    console.log(`⚖️  Rechtsangaben aus settings.rechtsangaben übernommen (ältere Fassung lief zwischendurch): Mail-Versand „${src.mailVersand}“, AV-Vertrag ${src.avVertrag ? 'bestätigt' : 'nicht bestätigt'}`);
  }
  const out = pickText(src, LEGAL_TEXT, { hoster: '', serverOrt: '', mailAnbieter: '' });
  out.avVertrag = !!out.hoster && (src.avVertrag === undefined ? out.hoster !== ALTER_HOSTER_STANDARD : src.avVertrag === true);   // ohne Hoster keine Bestätigung
  out.mailVersand = MAIL_VERSAND.includes(src.mailVersand) ? src.mailVersand : DEFAULT_SETTINGS.legal.mailVersand;
  return out;
}
/**
 * Hinweise für den Admin (Übersicht): fehlende Pflichtangaben für Rechnungen mit Umsatzsteuer und — wenn lib/legal.js
 * geladen ist — dessen legalWarnings() (Impressum-Pflichtangaben, Platzhalter-Adresse, Telefon …)
 */
function settingsHinweise() {
  const co = settings.company || {};
  const out = [];
  // § 14 Abs. 4 Nr. 2 UStG bzw. § 34a Satz 1 Nr. 2 UStDV: auch Kleinunternehmer-Rechnungen tragen Steuernummer oder USt-IdNr.
  // (ausgenommen nur Kleinbetragsrechnungen bis 250 €, § 33 UStDV)
  if (!String(co.steuerNr || '').trim() && !String(co.ustId || '').trim()) {
    out.push(co.kleinunternehmer
      ? 'Steuernummer fehlt: Auch als Kleinunternehmer muss jede Rechnung über 250 € die Steuernummer oder USt-IdNr. tragen (§ 34a UStDV) – bitte unter Firma eintragen.'
      : 'Rechnungen mit Umsatzsteuer brauchen eine Steuernummer oder USt-IdNr. – bitte unter Firma eintragen.');
  }
  // IBAN: Platzhalter aus der Grundeinstellung oder falsche Prüfziffer — Rechnung und Bestätigungsmail nennen sie als Zahlungsziel
  const iban = String(co.iban || '').replace(/\s+/g, '').toUpperCase();
  if (/^[A-Z]{2}00/.test(iban) || /^DE0+$/.test(iban)) out.push('Bankverbindung: Die IBAN ist noch der Platzhalter „DE00 …“ – Rechnungen und Bestätigungsmails nennen sie als Zahlungsziel. Bitte unter Firma die echte IBAN eintragen.');
  else if (iban && !ibanPruefzifferOk(iban)) out.push(`Bankverbindung: Die Prüfziffer der IBAN ${iban.slice(0, 4)} … stimmt nicht – bitte unter Firma prüfen (Tippfehler?).`);
  // Nummern, die bei einem Schreibfehler nicht vergeben werden konnten (belegNrFreigeben) — Lücke mit Grund für die Buchhaltung
  for (const l of (Array.isArray(settings.belegLuecken) ? settings.belegLuecken : []).slice(-5)) {
    out.push(`Nummernkreis: Belegnummer ${l.nr} wurde am ${dateDE(l.at)} nicht vergeben (${l.grund}) – Lücke bitte in der Buchhaltung vermerken.`);
  }
  if (historieDefekt) out.push(`Preis-Historie war beim Start unlesbar (gesichert als ${historieDefekt}) – die Streichpreise der nächsten 30 Tage (niedrigster Preis vor einer Aktion) bitte prüfen.`);
  if (historieGesperrt) out.push('Preis-Historie (data/preis-historie.json) ist nicht lesbar und wird nicht fortgeschrieben – bitte Datei prüfen und den Shop neu starten.');
  if (speicherZuletzt !== null && speicherZuletzt < 2 * MIN_FREI) out.push(`Speicher fast voll: nur noch ${(speicherZuletzt / 1e9).toFixed(1).replace('.', ',')} GB frei – bitte Platz schaffen (alte Sicherungen, Protokolle).`);
  if (Object.keys(designs).length > 50_000 || Object.keys(lists).length > 10_000) out.push(`Ungewöhnlich viele Design-Codes (${Object.keys(designs).length}) bzw. Listen (${Object.keys(lists).length}) – bitte data/designs.json und data/lists.json prüfen (Missbrauch?).`);
  if (adminStandardPw) out.push('Admin-Passwort: Es gilt noch das früher veröffentlichte Standard-Passwort – bitte sofort unter „Mein Zugang“ (oder System → Mein Passwort) ein eigenes setzen.');
  let outbox = null;
  try { outbox = mailer.defekt(); } catch { /* beim Start ist der Mailer noch nicht angelegt */ }
  if (outbox) out.push(`E-Mail-Protokoll (data/mail-outbox.json) war beim Start beschädigt${outbox.datei ? ` – gesichert als data/${outbox.datei}` : ''}. ${outbox.gerettet} gespeicherte Mail(s) stehen unter E-Mail als „nicht zugestellt“: bitte prüfen und ggf. „Erneut“ senden. Fehlt dort eine Bestätigung, sie in der Bestellung neu senden.`);
  if (bestellungenDefekt.size) out.push(`Bestellung ${[...bestellungenDefekt].join(', ')}: order.json ist beschädigt und fehlt in der Liste – bitte aus der Sicherung (/var/backups/formsam) zurückholen.`);
  let legal = null;
  try { legal = typeof legalMod?.legalWarnings === 'function' ? legalMod.legalWarnings(settings) : null; } catch { legal = null; }
  if (Array.isArray(legal)) out.push(...legal.map(String));
  else if (!String(co.owner || '').trim()) out.push('Firma: Inhaber (voller Name) fehlt – er gehört auf Rechnungen und ins Impressum.');
  return out;
}

let settings;
function loadSettings() {
  mkdirSync(DATA, { recursive: true });
  // Fehlt settings.json, ist das eine Neuinstallation (Standardwerte). Ist sie da, aber unlesbar, bricht der Start ab (ladeDatei) —
  // nie still mit Standardwerten weiterlaufen (anderes Admin-Passwort, Mail aus, Gutscheine und Nummernkreise zurückgesetzt)
  const gespeichert = ladeDatei(SETTINGS_FILE, { pruefe: nurObjekt });
  settings = gespeichert ? { ...DEFAULT_SETTINGS, ...gespeichert } : structuredClone(DEFAULT_SETTINGS);
  // Filament-Farben einmalig aus content.json übernehmen
  if (!Array.isArray(settings.colors)) {
    try {
      const content = JSON.parse(readFileSync(path.join(PUBLIC, 'content.json'), 'utf8'));
      settings.colors = content.colors.map((c) => ({ ...c, active: true, note: '' }));
    } catch { settings.colors = []; }
  }
  if (!Array.isArray(settings.coupons)) settings.coupons = [];
  // Gutscheine: nur Objekte; mitAktion (mit laufender Aktion kombinierbar) fehlt bei älteren Einträgen → false
  settings.coupons = settings.coupons.filter((c) => c && typeof c === 'object');
  for (const c of settings.coupons) c.mitAktion = !!c.mitAktion;
  // Migration: Gutschrift-Codes aus Reklamationen („GS-XXXX-XXXX“, Notiz „Gutschrift … zu <Bestellung>“) sind Guthaben —
  // einmal pro Betrag einlösbar (Rest bleibt) und auch während einer Aktion gültig
  for (const c of settings.coupons) {
    if (c.guthaben === undefined && c.type === 'fixed' && /^GS-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(String(c.code || '')) && /^Gutschrift\b/.test(String(c.note || ''))) {
      c.guthaben = true; c.mitAktion = true;
    }
    // Guthaben gilt ohne Mindestbestellwert und auch während einer Aktion (Gutschrift-Beleg, AGB § 14) — ältere Einstellungen angleichen
    if (c.guthaben) { c.minOrder = 0; c.mitAktion = true; }
  }
  // Preise: auf Cent runden, fehlende Teile (Versand, Produkte, Währung) auffüllen — Altstände laufen ohne Handarbeit weiter
  settings.pricing = preiseBeimLaden(settings.pricing);
  // Aktionen: Array erzwingen, kaputte Einträge verwerfen (Meldung im Log)
  settings.aktionen = sanitizeAktionen(settings.aktionen, { lenient: true });
  // Admin-Passwort nur als scrypt-Hash (adminKeyHash). Ein Klartext-adminKey (ältere settings.json, von Hand oder per Skript
  // gesetzt) wird umgestellt — dasselbe Passwort gilt weiter. Fehlt beides oder ist der Hash kaputt, gibt es ein zufälliges Passwort,
  // das genau einmal im Protokoll steht (kein bekanntes Standard-Passwort mehr). An der Stelle von adminKey steht danach ein
  // Platzhalter (adminKeyPlatzhalter, siehe adminPlatzhalterSetzen) — den erkennt diese Fassung und lässt ihn stehen
  const platzhalter = adminKeyIstPlatzhalter(settings);
  if (!platzhalter && typeof settings.adminKey === 'string' && settings.adminKey.trim()) {
    settings.adminKeyHash = pwHashSync(settings.adminKey);
    console.log('🔐 Admin-Passwort: Klartext in settings.json durch einen scrypt-Hash ersetzt (das Passwort bleibt gleich)');
    adminStandardPw = ADMIN_STANDARD_PW.includes(settings.adminKey);
  } else if (!pwHashGueltig(settings.adminKeyHash)) {
    const neu = crypto.randomBytes(15).toString('base64url');
    settings.adminKeyHash = pwHashSync(neu);
    console.warn(`🔐 ${gespeichert ? 'settings.json ohne gültiges Admin-Passwort' : 'Neuinstallation'} – neues Admin-Passwort (steht nur hier, bitte notieren und im Admin unter System ändern): ${neu}`);
  }
  if (!platzhalter) adminPlatzhalterSetzen(settings);
  // Gilt noch ein früher veröffentlichtes Standard-Passwort (auch nach einer früheren Umstellung)? → laut melden + Admin-Hinweis
  else adminStandardPw = ADMIN_STANDARD_PW.some((pw) => pwHashStimmtSync(pw, settings.adminKeyHash));
  if (adminStandardPw) console.warn(`🔐 ACHTUNG: Das Admin-Passwort ist noch ein früher bekanntes Standard-Passwort (${ADMIN_STANDARD_PW.join(' / ')}) – bitte sofort im Admin unter „Mein Zugang“ ändern (oder: node tools/admin-passwort.mjs).`);
  if (typeof settings.pricing.gravur !== 'number') settings.pricing.gravur = 3.00;
  if (!settings.pricing.volumen) settings.pricing.volumen = { prozent: 60, euro: 0 };
  // Migration Aufpreise: Muster (Betreiber-Wunsch: Lamellen +3 €), Farbschrift +2 €
  settings.pricing.muster = (settings.pricing.muster && typeof settings.pricing.muster === 'object')
    ? sanitizeMuster(settings.pricing.muster) : { lamellen: 3 };
  settings.pricing.farbschrift = typeof settings.pricing.farbschrift === 'number' ? euro(settings.pricing.farbschrift) : 2;
  settings.printing = { ...DEFAULT_SETTINGS.printing, ...(settings.printing || {}) };
  settings.mail = { ...DEFAULT_SETTINGS.mail, ...(settings.mail || {}) };
  // Gutschrift-Nummernkreis (Reklamationen)
  if (typeof settings.creditPrefix !== 'string') settings.creditPrefix = DEFAULT_SETTINGS.creditPrefix;
  settings.nextCredit = Math.max(1, Math.round(Number(settings.nextCredit)) || 1);
  // Stand der Einstellungen (rev): zählt jedes Speichern im Admin — ein veralteter Admin-Tab bekommt 409, statt still zu überschreiben
  settings.rev = Math.max(0, Math.round(Number(settings.rev)) || 0);
  // Migration Produktschalter: fehlt in älteren settings.json → Eierbecher aus (siehe DEFAULT_SETTINGS.produkte)
  settings.produkte = sanitizeProdukte(settings.produkte);
  // Migration: Finishes (matt/glanz/metall) + bekannte Silk-/Glossy-PLA-Farben
  if (!settings.colorsV2) {
    for (const c of settings.colors) if (!c.finish) c.finish = 'matt';
    const have = new Set(settings.colors.map((c) => c.id));
    const neu = [
      { id: 'gold', name: 'Gold', hex: '#d4af37', finish: 'metall', note: 'Silk/Metallic PLA' },
      { id: 'silber', name: 'Silber', hex: '#c7c9cc', finish: 'metall', note: 'Silk/Metallic PLA' },
      { id: 'kupfer', name: 'Kupfer', hex: '#b87333', finish: 'metall', note: 'Silk/Metallic PLA' },
      { id: 'feuerrot', name: 'Feuerrot', hex: '#c8102e', finish: 'glanz', note: 'Glossy PLA' },
      { id: 'tiefschwarz', name: 'Tiefschwarz', hex: '#1a1a1c', finish: 'glanz', note: 'Glossy PLA' },
      { id: 'perlmutt', name: 'Perlmutt', hex: '#ece6da', finish: 'metall', note: 'Silk PLA' },
    ];
    for (const c of neu) if (!have.has(c.id)) settings.colors.push({ ...c, active: true });
    settings.colorsV2 = true;
  }
  // Migration: Farbaufpreis je Körperfarbe (€/Stück, Standard 0)
  for (const c of settings.colors) if (c && typeof c === 'object') c.aufpreis = euro(c.aufpreis);
  // Lieferzeit je Farbe / „auf Anfrage“: ältere Farben haben die Felder nicht (= allgemeine Lieferzeit, bestellbar) und bekommen sie
  // erst beim nächsten Speichern im Admin. Eine von Hand unlesbar eingetragene Lieferzeit gilt als leer (Meldung im Protokoll),
  // „auf Anfrage“ nur bei true — so lesen Konfigurator, Kasse, Belege und Rechtstexte dieselben Werte.
  for (const c of settings.colors) {
    if (!c || typeof c !== 'object') continue;
    if (c.lieferzeit !== undefined) {
      const lz = preisRegel.lieferzeitNorm(c.lieferzeit);
      if (lz === null) console.warn(`⚠️  Farbe „${c.name}“: Lieferzeit „${String(c.lieferzeit).slice(0, 60)}“ unlesbar – es gilt die allgemeine Lieferzeit`);
      c.lieferzeit = lz || '';
    }
    if (c.aufAnfrage !== undefined) c.aufAnfrage = c.aufAnfrage === true;
  }
  // Migration Marke (formsam): alter Firmenname „OVJU — …“ → „formsam“, Absendername „OVJU“ → „formsam“.
  // Neue Felder (Land, Steuernummer, Shop- und Rechtsangaben) mit Standardwerten auffüllen — Adresse, IBAN usw. bleiben, wie sie sind.
  const co = { ...plainObj(settings.company) };
  if (/ovju/i.test(String(co.name || ''))) co.name = DEFAULT_SETTINGS.company.name;
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS.company)) if (co[k] === undefined || co[k] === null) co[k] = v;
  settings.company = co;
  if (/ovju/i.test(String(settings.mail.fromName || ''))) settings.mail.fromName = DEFAULT_SETTINGS.mail.fromName;
  settings.shop = sanitizeShop(settings.shop);
  settings.legal = sanitizeLegal(settings.legal, settings.rechtsangaben);
  // Empfehlungsprogramm: fehlt in älteren settings.json → aus, Standardsätze (lib/empfehlung.js EMPFEHLUNG_STANDARD)
  settings.empfehlung = empf.einstellungenLaden(settings.empfehlung);
  // Finanzen: Kostensätze — fehlen in älteren settings.json → Standard-Schätzwerte (lib/finanzen.js FINANZ_STANDARD, gespeichertAt null).
  // Noch nie vom Inhaber gespeichert (ohne gespeichertAt): die aktuellen Standardwerte statt der beim ersten Start mitgeschriebenen — ein
  // geänderter Standard (z. B. die PayPal-Gebühr) gilt so auch dort
  const finanzen0 = finanzLib.einstellungenLaden(settings.finanzen);
  settings.finanzen = finanzen0.gespeichertAt ? finanzen0 : finanzLib.einstellungenLaden(null);
  // Desktop-Startseite: fehlt in älteren settings.json → alles leer (Abschnitte ausgeblendet), Sets = Startbestand (lib/startseite.js)
  settings.startseite = startseiteLib.startseiteLaden(settings.startseite, (m) => console.warn(`⚠️  ${m}`));
  for (const h of settingsHinweise()) console.warn(`⚠️  ${h}`);
  saveSettings().catch((err) => console.error('Einstellungen konnten nicht gespeichert werden:', err?.message || err));
}
// Atomar (Temp-Datei + rename) und nacheinander: ein Absturz mitten im Schreiben hinterlässt nie eine halbe settings.json,
// und zwei schnelle Speichervorgänge überholen sich nicht (der spätere Stand gewinnt)
let settingsWrite = Promise.resolve();
function saveSettings() {
  settings.rechtsangaben = rechtsSpiegel(plainObj(settings.legal));   // Spiegel für den Rückweg (sanitizeLegal)
  const json = JSON.stringify(settings, null, 2);   // Stand zum Aufrufzeitpunkt
  settingsWrite = settingsWrite.catch(() => {}).then(() => writeFileAtomic(SETTINGS_FILE, json));
  return settingsWrite;
}
/**
 * Kaufangaben für /lampen (lib/lampen-seite.js lampenSeite({ kauf })) — null, solange Lampenschirme nicht bestellbar sind (Produktschalter):
 *   { werte (settings.pricing.lampe, für lampen-produkt.js lampenPreis), lieferzeit (Standard; eine Farbe kann länger brauchen), ust, versandHtml,
 *     hersteller (Art. 19 GPSR, wie auf den Produktseiten) }
 * Hinweise im selben Wortlaut wie am Vasenpreis im Konfigurator (pricing.js ustText · versandHTML lang); „Versandkostenfrei“, wenn schon der
 * günstigste Schirm die Freigrenze erreicht.
 */
function lampenKauf() {
  if (!produktAktiv('lampe')) return null;
  return {
    werte: { ...settings.pricing.lampe },
    lieferzeit: lieferzeitText(settings),
    ust: preisRegel.ustText({ shop: { kleinunternehmer: !!settings.company?.kleinunternehmer } }),
    versandHtml: preisRegel.versandHTML({ preis: lampenAb() }, { shipping: settings.pricing?.shipping }),
    hersteller: herstellerDaten(),
  };
}
let atomicSeq = 0;
/** Datei atomar schreiben (Temp-Datei im selben Ordner + rename) */
async function writeFileAtomic(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now().toString(36)}${(++atomicSeq).toString(36)}.tmp`;
  try {
    await writeFile(tmp, data);
    await rename(tmp, file);
  } catch (err) {
    await rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Datendateien (settings, users, sessions, designs, lists, paypal-captures): Laden beim Start, Speichern atomar und nacheinander.
//   Fehlt eine Datei, beginnt sie leer (Neuinstallation). Ist sie da, aber nicht lesbar oder kein gültiges JSON, bricht der Start
//   mit klarer Meldung ab (startAbbruch) — sonst liefe der Shop mit leeren Konten/Codes oder Standard-Einstellungen weiter und
//   überschriebe die Datei beim nächsten Speichern. Ausnahme sessions.json (nur Anmeldungen): als .defekt-<Zeit> beiseitelegen,
//   laut warnen, leer weiter. Gespeichert wird über writeFileAtomic in einer Kette je Datei (speicherKette).
// ---------------------------------------------------------------------------
const SICHERUNG_HINWEIS = 'Sicherungen: /var/backups/formsam auf dem Produktivserver (täglich, 14 Tage). Datei von dort zurückholen oder reparieren, dann den Shop neu starten (README, Abschnitt „Daten, Sicherung und defekte Dateien“).';
/** JSON-Datei lesen → Wert (geprüft) | null, wenn sie fehlt; unlesbar → beiseitelegen (beiseite) oder Startabbruch */
function ladeDatei(file, { pruefe = (v) => v, beiseite = false } = {}) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch (err) {
    if (err.code === 'ENOENT') return null;
    return dateiDefekt(file, `nicht lesbar (${err.code || err.message})`, beiseite);
  }
  try { return pruefe(JSON.parse(text)); } catch (err) { return dateiDefekt(file, `beschädigt (${err.message})`, beiseite); }
}
function dateiDefekt(file, grund, beiseite) {
  if (beiseite) {
    const backup = `${file}.defekt-${Date.now()}`;
    try {
      renameSync(file, backup);
      console.error(`⚠️  ${path.basename(file)} ${grund} – gesichert als ${path.basename(backup)}, leer weiter`);
      return null;
    } catch (e2) { grund += `; Sichern als ${path.basename(backup)} fehlgeschlagen (${e2.code || e2.message})`; }
  }
  throw Object.assign(new Error(`${file} ist ${grund}`), { startAbbruch: true });
}
const nurObjekt = (v) => { if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('kein JSON-Objekt'); return v; };
/**
 * Speichern je Datei: atomar (writeFileAtomic) und nacheinander. Wer speichert, während ein Schreibvorgang noch wartet, fährt in
 * diesem mit — serialisiert wird erst beim Start des Schreibens, also immer der neueste Stand. → () => Promise (nach dem Schreiben)
 */
function speicherKette(file, stand) {
  let letzte = Promise.resolve(), wartend = null;
  return () => {
    if (wartend) return wartend;
    wartend = letzte.catch(() => {}).then(() => { wartend = null; return writeFileAtomic(file, stand()); });
    letzte = wartend;
    return wartend;
  };
}
const speicherFehler = (was) => (err) => console.error(`${was} konnte nicht gespeichert werden:`, err?.message || err);

// --- Passwörter (Kundenkonten, Admin): crypto.scrypt asynchron — blockiert den Shop nicht wie scryptSync. Höchstens SCRYPT_PARALLEL
//   Rechnungen gleichzeitig: scrypt läuft im libuv-Threadpool (4 Plätze), den auch jeder Dateizugriff braucht — ein Schub
//   Rateversuche darf Seiten, Skripte und Druckdateien nicht ausbremsen. Prüfungen (pruefung = true: Anmeldung, Admin-Passwort)
//   scheitern sofort mit code 'ueberlast' (→ 503 „Gerade ist sehr viel los“), wenn schon SCRYPT_WARTEND_MAX warten — die
//   Warteschlange wächst nicht unbegrenzt. Die Admin-Prüfung (vorrang) hat eine eigene kleine Warteschlange, die vor der gemeinsamen
//   drankommt: Ein Schub Kunden-Anmeldungen sperrt den Admin nicht aus. Neue Passwörter (Registrierung, Reset, Wechsel; vorher
//   gebremst) warten immer. Wie viele Prüfungen ein Anschluss gleichzeitig belegen darf, regelt pruefPlatz().
const SCRYPT_PARALLEL = 2, SCRYPT_WARTEND_MAX = 100, SCRYPT_VORRANG_MAX = 10;
const UEBERLAST = { ok: false, code: 'ueberlast', error: 'Gerade ist sehr viel los – bitte versuch es in einer Minute noch einmal.' };
let scryptLaeuft = 0;
const scryptWarten = [], scryptVorrang = [];
function scryptAsync(pw, salt, len, pruefung = false, vorrang = false) {
  const schlange = vorrang ? scryptVorrang : scryptWarten;
  if (pruefung && scryptLaeuft >= SCRYPT_PARALLEL && schlange.length >= (vorrang ? SCRYPT_VORRANG_MAX : SCRYPT_WARTEND_MAX)) return Promise.reject(Object.assign(new Error('scrypt ausgelastet'), { code: 'ueberlast' }));
  return new Promise((ok, fail) => {
    const los = () => {
      scryptLaeuft++;
      const fertig = (err, key) => { scryptLaeuft--; (scryptVorrang.shift() || scryptWarten.shift())?.(); if (err) fail(err); else ok(key); };
      try { crypto.scrypt(String(pw), salt, len, fertig); } catch (err) { fertig(err); }
    };
    if (scryptLaeuft < SCRYPT_PARALLEL) los(); else schlange.push(los);
  });
}
/**
 * Faire Verteilung der Passwortprüfungen (Anmeldung, Passwort ändern, Konto löschen, Admin): In die gemeinsame scrypt-Warteschlange
 * kommen je Bremsen-Adresse (clientIp: IPv4, IPv6-/64) höchstens PRUEF_JE_NETZ und je IPv6-/48 höchstens PRUEF_JE_48 Prüfungen
 * gleichzeitig; weitere warten beim eigenen Anschluss (höchstens PRUEF_WARTEND_JE_NETZ, insgesamt PRUEF_WARTEND_MAX, darüber
 * null → 503). Sonst füllten wenige Adressen mit richtigen Passwörtern die gemeinsame Warteschlange, und alle anderen bekämen
 * „Gerade ist sehr viel los“. → Promise mit Freigabe-Funktion (nach der Prüfung aufrufen) oder null
 */
const PRUEF_JE_NETZ = 3, PRUEF_JE_48 = 12, PRUEF_WARTEND_JE_NETZ = 30, PRUEF_WARTEND_MAX = 1000;
const pruefLaeuft = new Map();    // Netz (/64 bzw. IPv4, /48) → Prüfungen in der scrypt-Warteschlange
const pruefWartend = new Map();   // Bremsen-Adresse → Prüfungen, die beim Anschluss warten
const pruefSchlange = [];         // [{ ip, hatPlatz, los }] in Ankunftsreihenfolge
const netz48 = (ip) => { const m = /^([0-9a-f]{1,4}:[0-9a-f]{1,4}:[0-9a-f]{1,4}):[0-9a-f]{1,4}::\/64$/.exec(ip); return m ? `${m[1]}::/48` : null; };
const zaehlen = (map, k, d) => { const n = (map.get(k) || 0) + d; if (n > 0) map.set(k, n); else map.delete(k); };
function pruefPlatz(ip) {
  const plaetze = [[ip, PRUEF_JE_NETZ], [netz48(ip), PRUEF_JE_48]].filter(([k]) => k);
  const hatPlatz = () => plaetze.every(([k, max]) => (pruefLaeuft.get(k) || 0) < max);
  const belegen = () => {
    for (const [k] of plaetze) zaehlen(pruefLaeuft, k, 1);
    let frei = false;
    return () => { if (frei) return; frei = true; for (const [k] of plaetze) zaehlen(pruefLaeuft, k, -1); pruefWeiter(); };
  };
  if (hatPlatz() && !pruefWartend.has(ip)) return Promise.resolve(belegen());   // wartende desselben Anschlusses nicht überholen
  if ((pruefWartend.get(ip) || 0) >= PRUEF_WARTEND_JE_NETZ || pruefSchlange.length >= PRUEF_WARTEND_MAX) return Promise.resolve(null);
  zaehlen(pruefWartend, ip, 1);
  return new Promise((ok) => pruefSchlange.push({ ip, hatPlatz, los: () => { zaehlen(pruefWartend, ip, -1); ok(belegen()); } }));
}
function pruefWeiter() {
  for (let i = 0; i < pruefSchlange.length; i++) {
    const w = pruefSchlange[i];
    if (w.hatPlatz()) { pruefSchlange.splice(i--, 1); w.los(); }
  }
}
/**
 * Platzhalter statt adminKey: Eine ältere Fassung (Rückkehr per git nach einem Update) kennt nur settings.adminKey und nähme ohne ihn
 * das früher bekannte Standard-Passwort „formsam-admin“. Deshalb steht dort ein zufälliger, nirgends angezeigter Wert — die alte
 * Fassung sperrt den Admin damit zu, statt ihn zu öffnen. adminKeyPlatzhalter = SHA-256 davon: Daran erkennt diese Fassung den
 * Platzhalter. Hat die alte Fassung adminKey inzwischen geändert (Admin → System), passt der SHA-256 nicht mehr → das neue Passwort
 * wird beim nächsten Start in den Hash übernommen. Gleiches Verfahren in tools/admin-passwort.mjs.
 */
function adminPlatzhalterSetzen(s) {
  s.adminKey = crypto.randomBytes(24).toString('base64url');
  s.adminKeyPlatzhalter = crypto.createHash('sha256').update(s.adminKey).digest('hex');
}
const adminKeyIstPlatzhalter = (s) => typeof s.adminKey === 'string' && typeof s.adminKeyPlatzhalter === 'string'
  && s.adminKeyPlatzhalter === crypto.createHash('sha256').update(s.adminKey).digest('hex');
/** Admin-Passwort → 'scrypt$salt$hash' (32 Bytes, wie das Wartungskennwort); synchron nur beim Start und in tools/admin-passwort.mjs */
function pwHashSync(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `scrypt$${salt}$${crypto.scryptSync(String(pw), salt, 32).toString('hex')}`;
}
async function pwHash(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `scrypt$${salt}$${(await scryptAsync(pw, salt, 32)).toString('hex')}`;
}
const pwHashGueltig = (h) => /^scrypt\$[0-9a-f]{16,64}\$[0-9a-f]{64}$/.test(String(h || ''));
/** Früher dokumentierte Standard-Passwörter (Neuinstallationen älterer Fassungen) — gelten nie als neues Passwort */
const ADMIN_STANDARD_PW = ['formsam-admin', 'ovju-admin'];
let adminStandardPw = false;   // das aktuelle Admin-Passwort ist eines davon (Startprüfung) → Admin-Hinweis bis zum Wechsel
function pwHashStimmtSync(pw, h) {
  if (!pwHashGueltig(h)) return false;
  const [, salt, hex] = h.split('$');
  return crypto.timingSafeEqual(crypto.scryptSync(String(pw), salt, 32), Buffer.from(hex, 'hex'));
}
async function pwHashStimmt(pw, h, vorrang = false) {
  if (!pwHashGueltig(h) || typeof pw !== 'string') return false;
  const [, salt, hex] = h.split('$');
  const a = await scryptAsync(pw, salt, 32, true, vorrang), b = Buffer.from(hex, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------------
// Preis-Historie (data/preis-historie.json) — § 11 PAngV: Wer eine Preisermäßigung bekannt gibt (Streichpreis, „−15 %“),
// muss den niedrigsten Gesamtpreis der letzten 30 Tage vor Beginn der Ermäßigung als Bezugspreis nennen, und eine
// Prozentangabe muss sich auf diesen Bezugspreis beziehen (Art. 6a RL 98/6/EG, EuGH C-330/23). Dafür merkt sich der
// Server jeden preisrelevanten Stand als Momentaufnahme:
//   { at (ISO), pricing: { products: { vase: { single, discounts }, eierbecher: { single, untersetzer, discounts } }, gravur, farbschrift,
//     muster, volumen }, colors: [{ id, aufpreis }], aktionen: [{ id, name, prozent, start, ende, produkte, muster, mengenrabatt }]
//     (nur aktive Aktionen) }
// discounts (Mengenstaffel) und mengenrabatt braucht der Warenkorb für den Zeilen-Streichpreis ab 2 Stück (pricing.js tiefstZeile:
// niedrigster Preis genau dieser Menge in den 30 Tagen); Einträge von vor dieser Erweiterung haben sie nicht → dort kein
// Zeilen-Streichpreis ab 2 Stück.
// Eine Momentaufnahme gilt von at bis zum nächsten at; vor dem ersten Eintrag gelten dessen Werte. Neuer Eintrag beim Start
// (wenn anders als der letzte) und nach jedem Admin-Speichern, das Preise, Farbaufpreise oder Aktionen ändert. Der erste
// Eintrag übernimmt ALLE aktiven Aktionen, auch abgelaufene (und abgelaufene pausierte — ob sie liefen, weiß der Server
// nicht; im Zweifel zählt der niedrigere Preis), damit frühere Aktionen im 30-Tage-Fenster mitzählen.
// Aufbewahrt wird alles der letzten 90 Tage + der letzte Eintrag davor (und was die Fenster laufender Aktionen brauchen).
// Gerechnet wird nur in pricing.js (referenzpreis(), eine Implementierung): im Browser aus /api/pricing, das unter preisHistorie
// kompakt die Einträge liefert, die die 30-Tage-Fenster der gerade laufenden Aktionen schneiden — und beim Bestellen im Server
// mit demselben Modul und demselben Stand (aktionsBezug), damit Rechnung und Mails die Zahlen der Kasse nennen.
// Individuelle Gutscheine und Mengenrabatte sind keine Preisermäßigung im Sinne von § 11 — der Mengenrabatt zählt nur beim
// Zeilen-Streichpreis mit (der Vergleich muss dieselbe Menge zum damaligen Preis nehmen).
// ---------------------------------------------------------------------------
const HISTORIE_FILE = path.join(DATA, 'preis-historie.json');
const TAG_MS = 864e5;
const REF_TAGE = 30;        // § 11 PAngV: Bezugszeitraum vor Beginn der Ermäßigung
const HISTORIE_TAGE = 90;   // Aufbewahrung
let preisHistorie = [];     // Momentaufnahmen, nach at aufsteigend
// Unlesbare preis-historie.json beim Start: historieDefekt = Name der Sicherung (Admin-Hinweis); historieGesperrt = die Datei
// ließ sich gar nicht lesen (z. B. Rechte) — dann wird sie nicht überschrieben, bis das behoben ist und der Shop neu startet
let historieDefekt = null;
let historieGesperrt = false;
/** Preisrelevanter Stand jetzt (ohne at); erste = true: auch abgelaufene pausierte Aktionen mitnehmen (siehe oben) */
/** Mengenstaffel für die Momentaufnahme: nur gültige Stufen { qty, off }, nach Menge sortiert */
const staffelStand = (list) => (Array.isArray(list) ? list : [])
  .map((t) => ({ qty: Math.round(Number(t?.qty)), off: Number(t?.off) }))
  .filter((t) => t.qty >= 1 && t.off > 0 && t.off < 100)
  .sort((x, y) => x.qty - y.qty);
function preisStand(erste = false, now = Date.now()) {
  const pr = settings.pricing || {};
  return {
    pricing: {
      products: {
        vase: { single: euro(pr.vase?.single), discounts: staffelStand(pr.vase?.discounts) },
        eierbecher: { single: euro(pr.eierbecher?.single), untersetzer: euro(pr.eierbecher?.untersetzer), discounts: staffelStand(pr.eierbecher?.discounts) },
        // Lampenschirme: Preiswerte (lampen-produkt.js), damit der Verlauf auch für sie von Anfang an vorliegt
        lampe: lampenPreisLaden(pr.lampe),
      },
      gravur: euro(pr.gravur),
      farbschrift: euro(pr.farbschrift),
      muster: sanitizeMuster(pr.muster),
      volumen: { prozent: Number(pr.volumen?.prozent) || 0, euro: Number(pr.volumen?.euro) || 0 },
    },
    // alle Farben (auch inaktive: priceItem rechnet ihren Aufpreis ebenfalls) — fehlt eine Farbe, zählt ihr Aufpreis als 0
    colors: (settings.colors || []).filter((c) => c && typeof c === 'object' && c.id).map((c) => ({ id: String(c.id), aufpreis: euro(c.aufpreis) })),
    aktionen: (settings.aktionen || []).filter((a) => a.aktiv || (erste && Date.parse(a.ende) <= now))
      .map((a) => ({ id: a.id, name: a.name, prozent: a.prozent, start: a.start, ende: a.ende, produkte: a.produkte, muster: Array.isArray(a.muster) ? a.muster : [], mengenrabatt: !!a.mengenrabatt })),
  };
}
const standKey = (e) => JSON.stringify({ pricing: e.pricing, colors: e.colors, aktionen: e.aktionen });
/**
 * preis-historie.json lesen (synchron, beim Start) — wie readWiderrufe(): fehlt die Datei, beginnt die Historie leer; ist sie
 * unlesbar (kaputtes JSON), wird sie als preis-historie.json.defekt-<Zeit> beiseitegelegt und im Log sowie im Admin gemeldet,
 * statt still mit einer neuen „ersten“ Momentaufnahme überschrieben zu werden (sonst wäre der 30-Tage-Nachweis weg).
 */
function loadPreisHistorie() {
  let text;
  try { text = readFileSync(HISTORIE_FILE, 'utf8'); } catch (err) {
    preisHistorie = [];
    if (err.code === 'ENOENT') return;
    historieGesperrt = true;
    console.error(`⚠️  preis-historie.json nicht lesbar (${err.code || err.message}) – sie wird nicht überschrieben; bitte Datei prüfen und den Shop neu starten`);
    return;
  }
  let raw;
  try {
    raw = JSON.parse(text);
    if (!Array.isArray(raw) && !Array.isArray(raw?.eintraege)) throw new Error('keine Liste');
  } catch (err) {
    const backup = `${HISTORIE_FILE}.defekt-${Date.now()}`;
    try {
      renameSync(HISTORIE_FILE, backup);
      historieDefekt = path.basename(backup);
      console.error(`⚠️  preis-historie.json unlesbar (${err.message}) – gesichert als ${historieDefekt}, neue Historie begonnen; Streichpreise laufender und kommender Aktionen (30-Tage-Bezugspreis) prüfen`);
    } catch (e2) {
      historieGesperrt = true;   // Sicherung nicht möglich → lieber gar nicht schreiben
      console.error(`⚠️  preis-historie.json unlesbar (${err.message}) und nicht zu sichern (${e2.message}) – sie wird nicht überschrieben`);
    }
    raw = [];
  }
  const list = Array.isArray(raw) ? raw : raw.eintraege;
  preisHistorie = list.filter((e) => e && typeof e === 'object' && Number.isFinite(Date.parse(e.at)) && e.pricing && typeof e.pricing === 'object')
    .map((e) => ({ at: new Date(Date.parse(e.at)).toISOString(), pricing: e.pricing, colors: Array.isArray(e.colors) ? e.colors : [], aktionen: Array.isArray(e.aktionen) ? e.aktionen : [] }))
    .sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
  if (list.length > preisHistorie.length) console.warn(`⚠️  preis-historie.json: ${list.length - preisHistorie.length} ungültige Einträge übersprungen`);
}
/**
 * Alte Einträge entfernen: behalten wird alles ab (jetzt − 90 Tage) und der letzte Eintrag davor — reicht ein 30-Tage-Fenster
 * einer noch laufenden oder geplanten Aktion weiter zurück, gilt dessen Beginn als Grenze.
 */
function prunePreisHistorie(now = Date.now()) {
  let grenze = now - HISTORIE_TAGE * TAG_MS;
  for (const a of settings.aktionen || []) {
    if (a.aktiv && Date.parse(a.ende) > now) grenze = Math.min(grenze, Date.parse(a.start) - REF_TAGE * TAG_MS);
  }
  let i = preisHistorie.findIndex((e) => Date.parse(e.at) >= grenze);
  if (i === -1) i = preisHistorie.length;
  if (i > 1) preisHistorie = preisHistorie.slice(i - 1);
}
// Atomar und nacheinander wie saveSettings()
let historieWrite = Promise.resolve();
/** Momentaufnahme anhängen, wenn sich der preisrelevante Stand geändert hat (Start, Admin-Speichern) — sonst nichts */
function notePreisHistorie() {
  if (historieGesperrt) return historieWrite;   // unlesbare Datei nicht überschreiben (siehe loadPreisHistorie)
  const now = Date.now();
  const stand = preisStand(!preisHistorie.length, now);
  const last = preisHistorie[preisHistorie.length - 1];
  if (last && standKey(last) === standKey(stand)) return historieWrite;
  const at = new Date(Math.max(now, last ? Date.parse(last.at) + 1 : 0)).toISOString();
  preisHistorie.push({ at, ...stand });
  prunePreisHistorie(now);
  // eine Zeile je Momentaufnahme — kompakt und trotzdem mit dem Auge lesbar
  const json = `{"version":1,"eintraege":[\n${preisHistorie.map((e) => JSON.stringify(e)).join(',\n')}\n]}\n`;
  historieWrite = historieWrite.catch(() => {}).then(() => writeFileAtomic(HISTORIE_FILE, json));
  return historieWrite;
}
/**
 * Kompakte Historie für /api/pricing: nur die Einträge, die die Fenster [start − 30 Tage, start) der gerade laufenden
 * Aktionen schneiden (der letzte Eintrag vor dem frühesten Fensterbeginn gilt dort noch; liegt keiner davor, der erste),
 * Muster- und Farbaufpreise nur > 0 (Farben als { id: aufpreis }), Aktionen nur, wenn ihr Zeitraum die Fenster berührt.
 */
function preisHistorieFuer(laufende) {
  if (!laufende.length || !preisHistorie.length) return [];
  const starts = laufende.map((a) => Date.parse(a.start));
  const von = Math.min(...starts) - REF_TAGE * TAG_MS, bis = Math.max(...starts);
  let i0 = 0;
  preisHistorie.forEach((e, i) => { if (Date.parse(e.at) <= von) i0 = i; });
  const out = [];
  for (let i = i0; i < preisHistorie.length; i++) {
    const e = preisHistorie[i];
    if (i > i0 && Date.parse(e.at) >= bis) break;
    const pr = e.pricing || {};
    out.push({
      at: e.at,
      pricing: {
        products: pr.products, gravur: pr.gravur, farbschrift: pr.farbschrift, volumen: pr.volumen,
        muster: Object.fromEntries(Object.entries(pr.muster || {}).filter(([, v]) => v > 0)),
      },
      colors: Object.fromEntries((e.colors || []).filter((c) => c.aufpreis > 0).map((c) => [c.id, c.aufpreis])),
      aktionen: (e.aktionen || []).filter((a) => Date.parse(a.start) < bis && Date.parse(a.ende) > von)
        .map(({ id, prozent, start, ende, produkte, muster, mengenrabatt }) => ({ id, prozent, start, ende, produkte, muster, mengenrabatt })),
    });
  }
  return out;
}
/** Alle Aktionen aus der Historie (je id + Zeitraum einmal, neuester Stand) — der Admin warnt damit auch vor gelöschten Vor-Aktionen */
function historieAktionen() {
  const map = new Map();
  for (const e of preisHistorie) for (const a of e.aktionen || []) map.set(`${a.id}|${a.start}|${a.ende}`, a);
  return [...map.values()];
}

// ---------------------------------------------------------------------------
// Kundenkonten (data/users.json) & Sessions (data/sessions.json)
// ---------------------------------------------------------------------------
const USERS_FILE = path.join(DATA, 'users.json');
const SESS_FILE = path.join(DATA, 'sessions.json');
let users = [];
let sessions = {};
function loadUsers() {
  // users.json kaputt → Startabbruch (ladeDatei); sessions.json kaputt → beiseitelegen, alle müssen sich neu anmelden
  users = ladeDatei(USERS_FILE, { pruefe: (v) => { if (!Array.isArray(nurObjekt(v).users)) throw new Error('Liste „users“ fehlt'); return v.users; } }) || [];
  sessions = ladeDatei(SESS_FILE, { pruefe: nurObjekt, beiseite: true }) || {};
  // alte Sessions (> 90 Tage) aufräumen
  const cutoff = Date.now() - SESSION_TTL;
  for (const [t, s] of Object.entries(sessions)) if (s.createdAt < cutoff) delete sessions[t];
}
const SESSION_TTL = 90 * 864e5;   // Anmeldung gilt 90 Tage — danach wird sie beim nächsten Zugriff bzw. Serverstart entfernt
const saveUsers = speicherKette(USERS_FILE, () => JSON.stringify({ users }, null, 2));

// ---------------------------------------------------------------------------
// Design-Codes (data/designs.json): kurzer Code ⇄ komplette Konfiguration.
// Der Code ist ein Hash der kanonischen Konfiguration → gleiches Design = gleicher Code.
// ---------------------------------------------------------------------------
const DESIGNS_FILE = path.join(DATA, 'designs.json');
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // ohne I/L/O/0/1 (verwechselbar)
const DESIGN_KEYS = ['product', 'preset', 'height', 'width', 'pattern', 'ribs', 'depth', 'twist', 'flow', 'flowWaves',
  'text', 'textSize', 'textPos', 'font', 'textStyle', 'textColor', 'saucer', 'customPoints', 'color', 'rim'];
let designs = {};
function loadDesigns() {
  designs = ladeDatei(DESIGNS_FILE, { pruefe: nurObjekt }) || {};
}
const saveDesigns = speicherKette(DESIGNS_FILE, () => JSON.stringify(designs));
// Abrufzähler (loads/lastLoad) gebündelt schreiben: ein Code-Abruf merkt sich nur die Änderung, gespeichert wird höchstens
// einmal je DESIGN_ZAEHLER_MS (vorher schrieb jeder Abruf die ganze designs.json neu). Beim Beenden kann ein Rest fehlen — egal.
const DESIGN_ZAEHLER_MS = 60_000;
let designZaehlerOffen = false;
setInterval(() => {
  if (!designZaehlerOffen) return;
  designZaehlerOffen = false;
  saveDesigns().catch(speicherFehler('designs.json (Abrufzähler)'));
}, DESIGN_ZAEHLER_MS).unref();
function canonicalDesign(cfg) {
  const out = {};
  for (const k of DESIGN_KEYS) {
    let v = cfg?.[k];
    if (v === undefined || v === null || v === '' || v === false) continue;
    if (k === 'rim' && v === 'glatt') continue;   // Standardrand → nicht Teil des Codes (bestehende Codes bleiben gültig)
    if (typeof v === 'number') v = Math.round(v * 1000) / 1000;
    if (k === 'customPoints') {
      if (!Array.isArray(v)) continue;
      v = v.slice(0, 40).map((pt) => [Math.round((pt[0] ?? pt.t ?? 0) * 1000) / 1000, Math.round((pt[1] ?? pt.r ?? 0) * 1000) / 1000]);
    } else if (typeof v === 'string') v = v.slice(0, 40);
    else if (typeof v !== 'number' && typeof v !== 'boolean') continue;
    out[k] = v;
  }
  return out;
}
function designCode(cfg) {
  const canon = canonicalDesign(cfg);
  const json = JSON.stringify(canon);
  const digest = crypto.createHash('sha256').update(json).digest();
  const chars = [...digest].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
  // 6 Zeichen; bei Kollision mit einem ANDEREN Design verlängern
  for (let len = 6; len <= chars.length; len++) {
    const code = chars.slice(0, len);
    const ex = designs[code];
    if (!ex || JSON.stringify(ex.config) === json) return { code, canon, isNew: !ex };
  }
  return { code: chars, canon, isNew: !designs[chars] };
}
const normalizeCode = (raw) => String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^OVJU/, '');

// Vorschaubilder zu Design-Codes (data/thumbs/CODE.jpg, ≤ 80 KB, vom Client gerendert)
const THUMBS = path.join(DATA, 'thumbs');

// ---------------------------------------------------------------------------
// Design-Listen (data/lists.json): Sammlungen von Design-Codes, z. B. für eine
// Hochzeit. Besitzer bearbeiten per Token, alle anderen lesen per Code/Link.
// ---------------------------------------------------------------------------
const LISTS_FILE = path.join(DATA, 'lists.json');
let lists = {};
function loadLists() { lists = ladeDatei(LISTS_FILE, { pruefe: nurObjekt }) || {}; }
const saveLists = speicherKette(LISTS_FILE, () => JSON.stringify(lists));
// Neue Listen-Codes: L + 9 Zeichen (31^9 ≈ 2,6 · 10^13 — nicht zu erraten, angezeigt als L-ABC-DEF-GHI); ältere mit 6 Zeichen bleiben gültig
const LISTE_CODE_LAENGE = 9;
function newListCode() {
  for (;;) {
    let c = 'L';
    for (let i = 0; i < LISTE_CODE_LAENGE; i++) c += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    if (!lists[c]) return c;
  }
}
const LIST_OCCASIONS = ['hochzeit', 'geburtstag', 'taufe', 'weihnachten', 'firma', 'sonstiges'];
/**
 * Positionen einer Liste: { code, qty } je Design-Code (gleiche zusammengefasst), dazu galerieId, wenn die Position aus der Entwürfe-Galerie
 * kam (Warenkorb als Liste gespeichert) — nur für einen freigegebenen Eintrag mit genau diesem Design-Code. Zurück im Warenkorb zählt sie so
 * wieder für Set-Rabatt und Galerie-Provision (beim Bestellen prüft galerieZeile sie ohnehin noch einmal).
 */
function cleanListItems(items) {
  const out = [];
  for (const it of Array.isArray(items) ? items.slice(0, 60) : []) {
    const code = normalizeCode(it?.code);
    if (!designs[code]) continue;
    const qty = Math.max(1, Math.min(50, Math.round(+it.qty || 1)));
    const gid = galerieIdAus(it?.galerieId);
    const g = gid ? galerie.find((e) => e.id === gid && e.code === code && galerieSichtbar(e)) : null;
    const ex = out.find((o) => o.code === code);
    if (ex) { ex.qty = Math.min(50, ex.qty + qty); if (g && !ex.galerieId) ex.galerieId = g.id; } else out.push({ code, qty, ...(g ? { galerieId: g.id } : {}) });
  }
  return out;
}
function publicList(l) {
  return {
    code: l.code, name: l.name, occasion: l.occasion, note: l.note || '',
    createdAt: l.createdAt, updatedAt: l.updatedAt,
    items: l.items.map((it) => ({ ...it, config: designs[it.code]?.config || null })).filter((it) => it.config),
  };
}

// ---------------------------------------------------------------------------
// Entwürfe-Galerie („Entwürfe zum Nachbestellen“): freigegebene Entwürfe aus Kundenkonten und vom Shop, mit Herzen, Teilen-Seite
// (/e/<id>) und Direktbestellung. Daten: data/galerie.json = Liste der Einträge
//   { id, code (Design-Code), titel, beschreibung, alias (Anzeigename), ownerUserId (null = vom Shop kuratiert),
//     status: wartet|frei|abgelehnt|versteckt, ablehnGrund, hervorgehoben, sort, bild (optional, Pfad unter /img/), likes, bestellt,
//     createdAt, freigegebenAt, einverstandenAt (Zeitpunkt des Häkchens beim Einreichen), einverstandenFassung (Wortlaut des Häkchens,
//     lib/galerie.js EINWILLIGUNG_FASSUNG), bildAt (eigenes Bild data/galerie-bilder/<ID>.jpg vorhanden, Zeitpunkt), bildSchluessel (Zugang
//     zum eigenen Bild, solange der Eintrag nicht freigegeben ist — nur Konto und Admin, siehe galerieBildPrivat) }
// und data/galerie-likes.json = { <Eintrag-ID>: [Konto-ID, …] } (je Konto höchstens ein Herz je Eintrag, keine IP). Beide atomar über
// speicherKette wie users/designs. Fehlt galerie.json (oder ist sie leer), legt der Start einmal die Entwürfe der Formenwelt
// (public/js/studio-designs.js) als freigegebene Shop-Entwürfe an; eine leere Liste [] (alles gelöscht) bleibt leer. Eine beschädigte
// Datei wird beiseitegelegt (…defekt-<Zeit>), der Shop läuft ohne Galerie weiter — sie ist für Bestellungen nicht nötig.
// Bilder: das eigene Bild eines Eintrags entsteht beim Einreichen (im Browser gerendert) bzw. beim Anlegen als Kopie des Vorschaubilds
// seines Codes und hängt fest am Eintrag — data/thumbs/<CODE>.jpg (erstes Bild gilt, ohne Anmeldung hochladbar) zeigt die Galerie nie
// direkt. Ein Design steht höchstens einmal in der Galerie (galerieGleiche, Vergleich wie bei der Bestellung).
// Bestellung: handleCheckout setzt line.galerie = { id, ownerUserId } nur für Positionen, die unverändert einem freigegebenen Eintrag
// entsprechen (galerieZeile, Regel in public/js/galerie-regel.js); „bestellt“ zählt bezahlte, nicht stornierte Bestellungen außer denen
// des Erstellers (galerieBestellungMerken, aus writeOrder und beim Start aus allen Bestellungen).
// ---------------------------------------------------------------------------
const GALERIE_FILE = path.join(DATA, 'galerie.json');
const GALERIE_LIKES_FILE = path.join(DATA, 'galerie-likes.json');
const GALERIE_BILDER = path.join(DATA, 'galerie-bilder');   // eigene Bilder der Einträge (<ID>.jpg)
const galerieBildDatei = (id) => path.join(GALERIE_BILDER, `${id}.jpg`);
let galerie = [];
let galerieLikes = {};
const saveGalerie = speicherKette(GALERIE_FILE, () => JSON.stringify(galerie, null, 2));
const saveGalerieLikes = speicherKette(GALERIE_LIKES_FILE, () => JSON.stringify(galerieLikes));
const GALERIE_EINREICHEN_TAG = 5;      // neue Einreichungen je Konto und Tag
const GALERIE_EINREICHEN_IP_TAG = 10;  // je Anschluss und Tag (mehrere Konten an einem Anschluss)
const GALERIE_EINREICHEN_ALLE = 60;    // insgesamt je Stunde — eine Flut füllt weder die Prüfliste noch das Postfach
const GALERIE_OFFEN_MAX = 20;          // wartende + freigegebene Einträge je Konto
const GALERIE_LIKE_KONTO = 120, GALERIE_LIKE_IP = 300;   // Herz-Klicks je Konto bzw. Anschluss und Stunde
const GALERIE_SEITE_MAX = 24;          // Einträge je Abruf der öffentlichen Liste
const galerieIdAus = (v) => { if (typeof v !== 'string') return null; const s = v.trim().toUpperCase(); return galerieLib.GALERIE_ID_RE.test(s) ? s : null; };
function newGalerieId() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 8; i++) c += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    if (!galerie.some((e) => e.id === c)) return c;
  }
}
const isoOderNull = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
// Eigenes Bild eines Eintrags, der nicht (mehr) öffentlich ist (wartet, abgelehnt, versteckt): nur mit ?s=<bildSchluessel> — den kennen
// nur Konto (galerieMein) und Admin (galerieAdminSicht), nie die öffentlichen Ansichten. Beim Verstecken bzw. Ablehnen eines freigegebenen
// Eintrags wird er neu gewürfelt: eine früher öffentliche Bildadresse (og:image, Messenger-Vorschau, Startseite) liefert dann 404.
const BILD_SCHLUESSEL_RE = /^[A-Za-z0-9_-]{16}$/;
const neuerBildSchluessel = () => crypto.randomBytes(12).toString('base64url');
/** Bildadresse für Konto und Admin: eigenes Bild mit &s=<Schlüssel> (gilt auch, solange der Eintrag nicht freigegeben ist) */
function galerieBildPrivat(e) {
  const u = galerieLib.galerieBild(e);
  return u && u.startsWith('/api/galerie/') && e.bildSchluessel ? `${u}&s=${e.bildSchluessel}` : u;
}
/** Passt ?s= zum Bildschlüssel des Eintrags? (konstante Zeit über SHA-256) */
const bildSchluesselPasst = (e, s) => typeof s === 'string' && !!s && typeof e?.bildSchluessel === 'string' && crypto.timingSafeEqual(sha256Buf(s), sha256Buf(e.bildSchluessel));
/** Gespeicherten Eintrag in Form bringen (Bestand, Handbearbeitung) — Unbrauchbares (ohne Kennung oder Code) fällt weg */
function galerieNormal(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
  const id = galerieIdAus(e.id), code = normalizeCode(e.code);
  if (!id || !/^[A-Z0-9]{4,40}$/.test(code)) return null;
  const text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  return {
    id, code, titel: text(e.titel, 200) || code, beschreibung: text(e.beschreibung, 600), alias: typeof e.alias === 'string' && e.alias ? e.alias.slice(0, 100) : null,
    ownerUserId: typeof e.ownerUserId === 'string' && e.ownerUserId ? e.ownerUserId : null,
    status: galerieLib.GALERIE_STATUS.includes(e.status) ? e.status : 'wartet', ablehnGrund: text(e.ablehnGrund, 600),
    hervorgehoben: e.hervorgehoben === true, sort: Number.isFinite(+e.sort) ? Math.round(+e.sort) : 0,
    bild: typeof e.bild === 'string' && /^\/img\/(studio|gallery)\/[\w.-]+\.(webp|jpe?g|png)$/i.test(e.bild) ? e.bild : null,
    likes: Math.max(0, Math.round(+e.likes) || 0), bestellt: Math.max(0, Math.round(+e.bestellt) || 0),
    createdAt: isoOderNull(e.createdAt) || new Date().toISOString(), freigegebenAt: isoOderNull(e.freigegebenAt),
    ...(isoOderNull(e.einverstandenAt) ? { einverstandenAt: e.einverstandenAt } : {}),
    ...(isoOderNull(e.freigabeMailAt) ? { freigabeMailAt: e.freigabeMailAt } : {}),
    ...(typeof e.einverstandenFassung === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.einverstandenFassung) ? { einverstandenFassung: e.einverstandenFassung } : {}),
    ...(isoOderNull(e.bildAt) ? { bildAt: e.bildAt } : {}),
    ...(typeof e.bildSchluessel === 'string' && BILD_SCHLUESSEL_RE.test(e.bildSchluessel) ? { bildSchluessel: e.bildSchluessel } : {}),
    // optionales Label des Inhabers für die Karten der Desktop-Startseite (z. B. „Signature“) — nur gesetzt, wenn es stimmt
    ...(typeof e.label === 'string' && galerieLib.labelAus(e.label).text ? { label: galerieLib.labelAus(e.label).text } : {}),
  };
}
function loadGalerie() {
  let leer = !existsSync(GALERIE_FILE);
  if (!leer) { try { leer = !readFileSync(GALERIE_FILE, 'utf8').trim(); } catch { /* ladeDatei meldet es */ } }
  const roh = leer ? null : ladeDatei(GALERIE_FILE, { pruefe: (v) => { if (!Array.isArray(v)) throw new Error('keine Liste'); return v; }, beiseite: true });
  const ids = new Set();
  galerie = (Array.isArray(roh) ? roh : []).map(galerieNormal).filter((e) => e && !ids.has(e.id) && ids.add(e.id));
  const likes = ladeDatei(GALERIE_LIKES_FILE, { pruefe: nurObjekt, beiseite: true });
  galerieLikes = {};
  if (likes) {
    for (const [id, l] of Object.entries(likes)) if (ids.has(id) && Array.isArray(l)) { const u = [...new Set(l.filter((x) => typeof x === 'string' && x))]; if (u.length) galerieLikes[id] = u; }
    for (const e of galerie) e.likes = (galerieLikes[e.id] || []).length;   // Zahl immer aus der Liste der Herzen
  }
  // Eigenes Bild weg (Handarbeit, Sicherung ohne den Ordner) → gilt als ohne Bild
  for (const e of galerie) if (e.bildAt && !existsSync(galerieBildDatei(e.id))) delete e.bildAt;
  // Bestand ohne Bildschlüssel (von vor dem Schlüssel): einmal anlegen
  let ohneSchluessel = 0;
  for (const e of galerie) if (e.bildAt && !e.bildSchluessel) { e.bildSchluessel = neuerBildSchluessel(); ohneSchluessel++; }
  if (ohneSchluessel && !leer) saveGalerie().catch(speicherFehler('galerie.json'));
  galerieWaisenEntfernen();
  if (leer) galerieStartbestand();
  erstellerKennungenNachholen();
  galerieBilderNachholen().catch((err) => console.error('Galerie: Bilder nicht übernommen:', err?.message || err));
}
/**
 * Einträge und Herzen von Konten, die es nicht mehr gibt, entfernen — wie galerieKontoWeg beim Löschen (der Anzeigename ist ein
 * personenbezogenes Datum). So entsteht das: Während eines Rückwegs auf eine Fassung ohne Galerie löscht jemand sein Konto; die alte
 * Fassung kennt galerie.json nicht. Läuft beim Start nach loadUsers; ohne users.json (frische Installation, Handarbeit) bleibt alles.
 */
function galerieWaisenEntfernen() {
  if (!existsSync(USERS_FILE)) return;
  const konten = new Set(users.map((u) => u.id));
  const waisen = galerie.filter((e) => e.ownerUserId && !konten.has(e.ownerUserId)).map((e) => e.id);
  let herzen = 0;
  for (const [id, l] of Object.entries(galerieLikes)) {
    const rest = l.filter((x) => konten.has(x));
    if (rest.length === l.length) continue;
    herzen += l.length - rest.length;
    if (rest.length) galerieLikes[id] = rest; else delete galerieLikes[id];
    const e = galerie.find((x) => x.id === id);
    if (e) e.likes = rest.length;
  }
  for (const id of waisen) galerieEntfernen(id);   // speichert galerie.json und löscht das eigene Bild
  if (herzen) { saveGalerieLikes().catch(speicherFehler('galerie-likes.json')); saveGalerie().catch(speicherFehler('galerie.json')); }
  if (waisen.length || herzen) console.log(`🖼️  Galerie: ${waisen.length} Eintrag/Einträge und ${herzen} Herz(en) gelöschter Konten entfernt`);
}
/** Bestand ohne jedes Bild (vor den eigenen Bildern eingereicht): einmal das Vorschaubild des Codes als festes eigenes Bild übernehmen */
async function galerieBilderNachholen() {
  let n = 0;
  for (const e of galerie) if (!e.bild && !e.bildAt && await galerieBildVomCode(e)) n++;
  if (n) { await saveGalerie(); console.log(`🖼️  Galerie: ${n} Eintrag/Einträge mit dem Vorschaubild ihres Codes als eigenem Bild`); }
}
/** Eigenes Bild eines Eintrags speichern (atomar) und vermerken */
async function galerieBildSchreiben(e, jpeg) {
  await writeFileAtomic(galerieBildDatei(e.id), jpeg);
  e.bildAt = new Date().toISOString();
  e.bildSchluessel ||= neuerBildSchluessel();
}
/** Vorschaubild des Design-Codes als eigenes Bild kopieren (Stand jetzt; spätere Änderungen am Vorschaubild ändern den Eintrag nicht) → true/false */
async function galerieBildVomCode(e) {
  let jpeg;
  try { jpeg = await readFile(path.join(THUMBS, `${e.code}.jpg`)); } catch { return false; }
  await galerieBildSchreiben(e, jpeg);
  return true;
}
/** Maße eines Galerie-Bildes für og:image:width/height (je Datei und Änderungszeit gemerkt) → { w, h, typ } | null */
const galerieMasseCache = new Map();
async function galerieBildMasse(e, pfad) {
  const datei = /^\/api\/galerie\//.test(pfad) ? galerieBildDatei(e.id) : path.join(PUBLIC, String(pfad).split('?')[0]);
  if (!datei.startsWith(PUBLIC + path.sep) && !datei.startsWith(GALERIE_BILDER + path.sep)) return null;
  try {
    const st = await stat(datei);
    const c = galerieMasseCache.get(datei);
    if (c && c.mtimeMs === st.mtimeMs) return c.masse;
    const masse = galerieLib.bildMasse(await readFile(datei));
    if (galerieMasseCache.size > 500) galerieMasseCache.clear();
    galerieMasseCache.set(datei, { mtimeMs: st.mtimeMs, masse });
    return masse;
  } catch { return null; }
}
/** Vergleichsschlüssel eines Design-Codes (ein Code steht immer für dieselbe Konfiguration → gemerkt) bzw. null ohne Code */
const galerieCodeSigs = new Map();
function codeSig(code) {
  if (!designs[code]) return null;
  if (!galerieCodeSigs.has(code)) { if (galerieCodeSigs.size > 5000) galerieCodeSigs.clear(); galerieCodeSigs.set(code, galerieSig(designs[code].config)); }
  return galerieCodeSigs.get(code);
}
/** Einträge außer den abgelehnten (und außer ohneId), die dieselbe Vase zeigen — ein Design steht höchstens einmal in der Galerie */
const galerieGleiche = (sig, ohneId = null) => galerie.filter((x) => x.id !== ohneId && x.status !== 'abgelehnt' && codeSig(x.code) === sig);
const galerieWer = (x) => (x.ownerUserId ? `von ${x.alias || 'einem Konto'}` : 'formsam-Entwurf');
/** Handy-Fassung eines Galerie-Fotos: galerie-x.jpg → galerie-x-700.webp (vom Admin im Browser erzeugt, PUT /api/admin/gallery/<name>/klein) */
const galerieKleinName = (f) => String(f).replace(/\.(jpe?g|png|webp)$/i, '') + '-700.webp';
/**
 * Die Handy-Fassungen unter den Dateinamen alle (Set): nur Dateien, zu denen es das Original gibt (gleicher Name ohne „-700.webp“ als
 * .jpg/.jpeg/.png/.webp) — ein hochgeladenes Foto, dessen Name zufällig auf „-700.webp“ endet („wohnzimmer-700.webp“), bleibt ein eigenes
 * Foto (sonst fehlte es in Admin, „Zuhause“ und bei den Produktfotos und ließe sich nicht mehr löschen)
 */
function galerieKleine(alle) {
  const namen = new Set(alle.map(galerieKleinName));
  return new Set(alle.filter((f) => namen.has(f)));
}
/** Bild einer Formenkarte in der 700-px-Fassung, falls vorhanden (die große Fassung bieten die Produktseiten per srcset an, vasenBilder) */
const galerieStudioBild = (src) => { const klein = String(src).replace(/\.webp$/, '-700.webp'); return existsSync(path.join(PUBLIC, klein)) ? klein : src; };
/** Schriftfarbe, die der Konfigurator ohne Auswahl setzt (app.js: „tiefschwarz“, sonst die erste aktive Farbe nach Finish) */
function standardSchriftfarbe() {
  const reihe = { matt: 0, glanz: 1, metall: 2 };
  const farben = (settings.colors || []).filter((c) => c?.active);
  return (farben.find((c) => c.id === 'tiefschwarz') || [...farben].sort((a, b) => (reihe[a.finish || 'matt'] ?? 0) - (reihe[b.finish || 'matt'] ?? 0))[0])?.id || null;
}
/** Startbestand: die Entwürfe der Formenwelt als freigegebene Shop-Entwürfe mit den Formenkarten als Bild (Design-Codes wie im Konfigurator) */
function galerieStartbestand() {
  const jetzt = new Date().toISOString();
  const schrift = standardSchriftfarbe();
  let neueCodes = 0;
  STUDIO_DESIGNS.forEach((d, i) => {
    const cfg = { ...KONF_STANDARD, ...(schrift ? { textColor: schrift } : {}), ...d.config, color: d.color };
    const k = pruefeKonfig(cfg, { farbeBekannt: (id) => (settings.colors || []).some((c) => c?.id === id && c.active) });
    if (k || !produktAktiv(cfg.product)) { console.warn(`🖼️  Galerie-Startbestand: „${d.name}“ übersprungen (${k || 'Produkt'})`); return; }
    let dc;
    try { dc = designCode(cfg); } catch { return; }
    if (dc.isNew) { designs[dc.code] = { config: dc.canon, createdAt: Date.now(), loads: 0 }; neueCodes++; }
    galerie.push({ id: newGalerieId(), code: dc.code, titel: d.name, beschreibung: d.description, alias: null, ownerUserId: null, status: 'frei', ablehnGrund: '',
      hervorgehoben: false, sort: i + 1, bild: galerieStudioBild(designImage(d)), likes: 0, bestellt: 0, createdAt: jetzt, freigegebenAt: jetzt });
  });
  if (neueCodes) saveDesigns().catch(speicherFehler('designs.json'));
  saveGalerie().catch(speicherFehler('galerie.json'));
  console.log(`🖼️  Galerie: Startbestand mit ${galerie.length} Entwürfen der Formenwelt angelegt (data/galerie.json)`);
}
/** Öffentlich sichtbar: freigegeben, Design-Code vorhanden, Produkt bestellbar */
const galerieSichtbar = (e) => e?.status === 'frei' && !!designs[e.code] && produktAktiv(designs[e.code].config?.product || 'vase');
// Ersteller-Seiten („Mehr von <Anzeigename>“, /von/<Kennung>): je Konto eine zufällige öffentliche Kennung (user.erstellerKennung, 8 Zeichen
// wie die Eintrag-IDs), angelegt mit der ersten Einreichung (Bestand: beim Start für Konten mit Einträgen). Sie verrät weder Konto-ID noch
// E-Mail-Adresse; mit dem Konto gelöscht, ist auch die Seite weg. Name auf der Seite = Anzeigename des neuesten freigegebenen Entwurfs.
// Hat der Ersteller einen gültigen persönlichen Empfehlungslink (empfehlerVon mit link: aktiv, nicht gesperrt, bestätigt, Programm an,
// freigeschaltet oder „Link für alle“), geben Teilen-Seite (/e/<id>), Ersteller-Seite und Einzelabruf seinen Code weiter — wie ein
// ?ref-Link (Galerie-Provision für den unveränderten Entwurf, Link-Provision für die übrigen Positionen derselben Bestellung,
// lib/empfehlung.js provisionenBerechnen). Ohne persönlichen Link gibt es nur die Galerie-Provision — die braucht keinen Code im Link.
function erstellerKennung(userId, { anlegen = false } = {}) {
  const u = userId ? users.find((x) => x.id === userId) : null;
  if (!u) return null;
  if (galerieLib.ERSTELLER_RE.test(u.erstellerKennung || '')) return u.erstellerKennung;
  if (!anlegen) return null;
  let k;
  do { k = ''; for (let i = 0; i < 8; i++) k += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]; } while (users.some((x) => x.erstellerKennung === k));
  u.erstellerKennung = k;
  saveUsers().catch(speicherFehler('users.json'));
  return k;
}
const erstellerMitKennung = (roh) => { const k = String(roh ?? '').trim().toUpperCase(); return galerieLib.ERSTELLER_RE.test(k) ? users.find((u) => u.erstellerKennung === k) || null : null; };
/** Öffentlich sichtbare Entwürfe eines Kontos (neueste Freigabe zuerst) */
const erstellerEintraege = (userId) => galerie.filter((e) => e.ownerUserId === userId && galerieSichtbar(e))
  .sort((a, b) => String(b.freigegebenAt || '').localeCompare(String(a.freigegebenAt || '')));
/** Empfehlungscode des Erstellers für Teilen-Links — nur, wenn sein persönlicher Link gilt (sonst null) */
const erstellerRef = (userId) => (userId ? empfehlerVon(userId, { link: true })?.code || null : null);
/** Ersteller-Seite eines Kontos → { kennung, name, anzahl, eintraege } oder null (ohne Kennung oder ohne freigegebenen Entwurf) */
function erstellerInfo(u) {
  if (!u || !galerieLib.ERSTELLER_RE.test(u.erstellerKennung || '')) return null;
  const eintraege = erstellerEintraege(u.id);
  if (!eintraege.length) return null;
  return { kennung: u.erstellerKennung, name: eintraege[0].alias || 'formsam-Kundin', anzahl: eintraege.length, eintraege };
}
/** Bestand ohne Kennung (Einträge von vor den Ersteller-Seiten): einmal beim Start anlegen */
function erstellerKennungenNachholen() {
  let n = 0;
  for (const id of new Set(galerie.filter((e) => e.ownerUserId).map((e) => e.ownerUserId))) {
    const u = users.find((x) => x.id === id);
    if (u && !galerieLib.ERSTELLER_RE.test(u.erstellerKennung || '')) { erstellerKennung(id, { anlegen: true }); n++; }
  }
  if (n) console.log(`🖼️  Galerie: ${n} Ersteller-Seite(n) für vorhandene Einträge angelegt (/von/<Kennung>)`);
}
const galerieFuerAlle = (e, u = null, { mitRef = false } = {}) => galerieLib.galerieOeffentlich(e, { config: designs[e.code]?.config || null, viewerId: u?.id || null,
  geliked: !!u && (galerieLikes[e.id] || []).includes(u.id), ersteller: erstellerKennung(e.ownerUserId), ref: mitRef ? erstellerRef(e.ownerUserId) : null });
/** Eintrag aus Sicht der Einreicherin (Konto): mit Status und Grund (abgelehnt bzw. ausgeblendet), Teilen-Adresse nur freigegeben (relativ, der Browser setzt seine Adresse davor) */
const galerieMein = (e) => ({
  id: e.id, code: e.code, titel: e.titel, beschreibung: e.beschreibung, alias: e.alias, status: e.status, statusText: galerieLib.STATUS_LABEL[e.status] || e.status,
  ablehnGrund: e.status === 'abgelehnt' || e.status === 'versteckt' ? e.ablehnGrund : '', likes: e.likes, bestellt: e.bestellt, bild: galerieBildPrivat(e), createdAt: e.createdAt,
  freigegebenAt: e.freigegebenAt, teilenUrl: e.status === 'frei' ? `/e/${e.id}` : null,
});
/** Bilder, die der Admin für einen Eintrag wählen kann: Formenkarten/Kampagnenbilder (700-px-Fassungen) und Fotos der Foto-Galerie */
async function galerieBildAuswahl() {
  const out = [];
  try { for (const f of (await readdir(path.join(PUBLIC, 'img', 'studio'))).filter((f) => /-700\.webp$/.test(f)).sort()) out.push(`/img/studio/${f}`); } catch { /* fehlt */ }
  // ohne Logos von Siegeln/Presse (Kategorie logo, Admin → Startseite) — die sind kein Bild eines Entwurfs
  try { for (const f of (await readdir(path.join(PUBLIC, 'img', 'gallery'))).filter((f) => /^[\w.-]+\.(jpe?g|png|webp)$/i.test(f) && !/^logo-/.test(f)).sort()) out.push(`/img/gallery/${f}`); } catch { /* fehlt */ }
  return out;
}
/**
 * Kassenzeile → { id, ownerUserId } oder null: nur, wenn die vom Browser mitgeschickte galerieId einen freigegebenen Eintrag nennt UND die
 * Position genau dessen Vase ist (galerieSig: gleiche Konfiguration samt Farbe wie der Design-Code des Eintrags). Die galerieId wird nie
 * blind übernommen — eine geänderte Gravur, Farbe, Größe … oder eine fremde ID ergibt null.
 */
function galerieZeile(item) {
  if (item?.product === 'lampe') return null;   // Lampenschirme gibt es nicht in der Galerie
  const id = galerieIdAus(item?.galerieId);
  const e = id && galerie.find((x) => x.id === id);
  if (!e || !galerieSichtbar(e)) return null;
  const cfg = item.config && typeof item.config === 'object' ? { ...item.config, product: item.product || item.config.product } : null;
  const farbe = typeof item.color === 'string' && item.color ? item.color : cfg?.color;
  if (!cfg || galerieSig(cfg, farbe) !== galerieSig(designs[e.code].config)) return null;
  return { id: e.id, ownerUserId: e.ownerUserId || null };
}
/**
 * „x-mal bestellt“ (öffentlich, Sortierung „Beliebt“): zählt je Eintrag die Bestellungen, die abgeschlossen, bezahlt (oder ohne
 * Zahlbetrag) und nicht storniert sind — nicht die des Erstellers selbst (gleiches Konto oder gleiche E-Mail-Adresse). Je Bestellung
 * und Eintrag einmal, gleich wie viele Positionen. Quelle sind die Bestellungen: writeOrder führt nach (Zahlung verbucht, Storno, Storno
 * aufgehoben), der Start zählt aus allen Bestellungen neu (loadCouponUse → galerieBestelltNeuZaehlen).
 */
const galerieGezaehlt = new Map();   // orderId → Set(Eintrag-ID), nur Bestellungen, die zählen
function galerieZaehlendeEintraege(o) {
  const ids = new Set();
  if (!o?.completedAt || o.status === 'storniert' || !(o.paymentStatus === 'bezahlt' || !(euro(o.total) > 0))) return ids;
  const mail = String(o.customer?.email || '').trim().toLowerCase();
  for (const l of o.lines || []) {
    const g = l?.galerie;
    if (!g || typeof g.id !== 'string') continue;
    if (g.ownerUserId) {
      if (o.userId && o.userId === g.ownerUserId) continue;
      const ersteller = users.find((u) => u.id === g.ownerUserId);
      if (ersteller && mail && String(ersteller.email || '').trim().toLowerCase() === mail) continue;
    }
    ids.add(g.id);
  }
  return ids;
}
/** Bestellung (neu geschrieben) für „bestellt“ nachführen; start = nur merken (der Start zählt danach alles neu) */
function galerieBestellungMerken(o, { start = false } = {}) {
  if (!o?.orderId) return;
  const neu = galerieZaehlendeEintraege(o), alt = galerieGezaehlt.get(o.orderId);
  if (neu.size) galerieGezaehlt.set(o.orderId, neu); else galerieGezaehlt.delete(o.orderId);
  if (start) return;
  let n = 0;
  for (const id of new Set([...(alt || []), ...neu])) {
    if (!!alt?.has(id) === neu.has(id)) continue;
    const e = galerie.find((x) => x.id === id);
    if (e) { e.bestellt = Math.max(0, (e.bestellt | 0) + (neu.has(id) ? 1 : -1)); n++; }
  }
  if (n) saveGalerie().catch(speicherFehler('galerie.json'));
}
/** Nach dem Einlesen aller Bestellungen beim Start: „bestellt“ aller Einträge aus den Bestellungen setzen */
function galerieBestelltNeuZaehlen() {
  const zahl = new Map();
  for (const ids of galerieGezaehlt.values()) for (const id of ids) zahl.set(id, (zahl.get(id) || 0) + 1);
  let n = 0;
  for (const e of galerie) { const z = zahl.get(e.id) || 0; if (e.bestellt !== z) { e.bestellt = z; n++; } }
  if (n) saveGalerie().catch(speicherFehler('galerie.json'));
}
/** Eintrag samt Herzen entfernen (Zurückziehen, Admin) — Bestellungen behalten ihr line.galerie */
function galerieEntfernen(id) {
  const i = galerie.findIndex((e) => e.id === id);
  if (i < 0) return false;
  galerie.splice(i, 1);
  const hatteLikes = !!galerieLikes[id];
  delete galerieLikes[id];
  saveGalerie().catch(speicherFehler('galerie.json'));
  if (hatteLikes) saveGalerieLikes().catch(speicherFehler('galerie-likes.json'));
  rm(galerieBildDatei(id), { force: true }).catch(() => {});   // eigenes Bild (falls vorhanden)
  return true;
}
/** Konto gelöscht: seine Einträge (Anzeigename ist ein personenbezogenes Datum) und seine Herzen verschwinden → Zahl der Einträge */
function galerieKontoWeg(userId) {
  const eigene = galerie.filter((e) => e.ownerUserId === userId).map((e) => e.id);
  for (const id of eigene) galerieEntfernen(id);
  let herzen = false;
  for (const [id, l] of Object.entries(galerieLikes)) {
    if (!l.includes(userId)) continue;
    herzen = true;
    const rest = l.filter((x) => x !== userId);
    if (rest.length) galerieLikes[id] = rest; else delete galerieLikes[id];
    const e = galerie.find((x) => x.id === id);
    if (e) e.likes = rest.length;
  }
  if (herzen) { saveGalerieLikes().catch(speicherFehler('galerie-likes.json')); saveGalerie().catch(speicherFehler('galerie.json')); }
  return eigene.length;
}
/** Datenauskunft: eigene Einträge (vollständig) und die Einträge, denen das Konto ein Herz gegeben hat (nur Kennung und Titel) */
const galerieKontoExport = (userId) => ({
  eintraege: galerie.filter((e) => e.ownerUserId === userId).map((e) => ({ ...e })),
  herzen: Object.entries(galerieLikes).filter(([, l]) => l.includes(userId)).map(([id]) => ({ id, titel: galerie.find((e) => e.id === id)?.titel || '' })),
});
async function galerieMailAdmin(e, u) {
  const admins = adminEmpfaenger();
  if (!admins.length) { console.warn(`✉️  Galerie-Entwurf ${e.id}: keine Admin-Adresse eingetragen – steht nur im Admin unter „Galerie-Entwürfe“`); return; }
  const m = adminGalerieEintrag({ eintrag: e, konto: { name: u.name, email: u.email }, settings, baseUrl: baseUrlFor(settings), gravur: gravurSichtbar(designs[e.code]?.config?.text).trim() });
  await mailer.queue({ to: admins, replyTo: antwortAn(u.email), subject: m.subject, text: m.text, html: m.html, kind: 'admin-galerie', ref: e.id });
}
/** Freigabe bzw. Einschränkung (abgelehnt | versteckt | entfernt, mit Grund — Art. 17 DSA) → Mail an die Konto-Adresse der Einreicherin (gelöschtes Konto: keine) */
async function galerieMailEntscheidung(e, ergebnis) {
  const u = e.ownerUserId && users.find((x) => x.id === e.ownerUserId);
  if (!u || !isEmail(u.email)) return;
  const baseUrl = baseUrlFor(settings);
  const name = kontoMailName(u.name);
  const info = ergebnis === 'frei' ? erstellerInfo(u) : null;
  const m = galerieEntscheidung({ eintrag: e, user: { name }, ergebnis, settings, baseUrl, teilenLink: ergebnis === 'frei' ? `${baseUrl}/e/${e.id}` : '',
    erstellerLink: info ? `${baseUrl}/von/${info.kennung}` : '', mitLink: !!erstellerRef(u.id) });   // Provision über den Teilen-Link nur mit persönlichem Link
  await mailer.queue({ to: { name, email: u.email }, subject: m.subject, text: m.text, html: m.html, kind: `galerie-${ergebnis}`, ref: e.id });
}
const methodeFalsch = (res, allow) => { res.setHeader('Allow', allow); return send(res, 405, { ok: false, error: 'Methode nicht erlaubt' }); };
const ganzzahl = (v, min, max, std) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : std; };
/** Body eines Herz-Klicks: leer oder { an: true|false } (fehlt an, wird umgeschaltet) */
async function kleinesJson(req) {
  const roh = (await readBody(req, 1024)).toString('utf8').trim();
  if (!roh) return {};
  let v = null;
  try { v = jsonAusAnfrage(roh); } catch { /* unten */ }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw httpError(400, 'Ungültige Anfrage');
  return v;
}
/** Eingaben des Admins für einen Eintrag (Titel, Beschreibung, Anzeigename, Bild, Reihenfolge, hervorgehoben) → { werte } | { error } */
async function galerieAdminWerte(b, { mitAlias = false } = {}) {
  const werte = {};
  if (b.titel !== undefined) { const t = galerieLib.titelAus(b.titel); if (t.error) return { error: t.error }; werte.titel = t.text; }
  if (b.beschreibung !== undefined) { const t = galerieLib.beschreibungAus(b.beschreibung); if (t.error) return { error: t.error }; werte.beschreibung = t.text; }
  if (mitAlias && b.alias !== undefined) { const t = galerieLib.aliasAus(b.alias); if (t.error) return { error: t.error }; werte.alias = t.text; }
  if (b.bild !== undefined) {
    if (b.bild === null || b.bild === '') werte.bild = null;
    else if (b.bild === '#code') { werte.bild = null; werte.bildVomCode = true; }   // Vorschaubild des Design-Codes als eigenes Bild übernehmen
    else if (typeof b.bild === 'string' && (await galerieBildAuswahl()).includes(b.bild)) werte.bild = b.bild;
    else return { error: 'Dieses Bild gibt es nicht – bitte eines aus der Liste wählen (oder das Vorschaubild des Design-Codes).' };
  }
  if (b.sort !== undefined) { const n = typeof b.sort === 'number' || typeof b.sort === 'string' ? Number(b.sort) : NaN; if (!Number.isInteger(n) || n < -999 || n > 999) return { error: 'Reihenfolge: ganze Zahl von −999 bis 999' }; werte.sort = n; }
  if (b.hervorgehoben !== undefined) { if (typeof b.hervorgehoben !== 'boolean') return { error: 'hervorgehoben: an oder aus (true/false)' }; werte.hervorgehoben = b.hervorgehoben; }
  // Label für die Karten der Desktop-Startseite ('' = keins) — Object.assign übernimmt es, '' löscht es unten
  if (b.label !== undefined) { const t = galerieLib.labelAus(b.label); if (t.error) return { error: t.error }; werte.label = t.text; }
  return { werte };
}
/** Eintrag für den Admin: mit Konto, Bildadresse (null = kein Bild, nicht freigebbar) und gleichen Entwürfen in anderen Einträgen */
const galerieAdminSicht = (e) => {
  const u = e.ownerUserId ? users.find((x) => x.id === e.ownerUserId) : null;
  const gleich = codeSig(e.code) ? galerieGleiche(codeSig(e.code), e.id).map((x) => ({ id: x.id, titel: x.titel, status: x.status, wer: galerieWer(x) })) : [];
  // gleiche Form in anderer Farbe (bloß umgefärbter fremder oder formsam-Entwurf?) — nur ein Hinweis für die Moderation
  const form = designs[e.code] ? formSig(designs[e.code].config) : null;
  const gleicheForm = form ? galerie.filter((x) => x.id !== e.id && x.status !== 'abgelehnt' && designs[x.code] && codeSig(x.code) !== codeSig(e.code) && formSig(designs[x.code].config) === form)
    .map((x) => ({ id: x.id, titel: x.titel, status: x.status, wer: galerieWer(x) })) : [];
  return { ...e, bildUrl: galerieBildPrivat(e), ki: galerieLib.kiBild(e.bild), config: designs[e.code]?.config || null, teilenUrl: `/e/${e.id}`, gleich, gleicheForm,
    konto: e.ownerUserId ? (u ? { name: u.name, email: u.email, bestaetigt: !!u.emailVerifiedAt } : { geloescht: true }) : null };
};

/** API der Galerie (öffentlich, Konto, Admin) → false, wenn die Adresse nicht dazugehört */
async function galerieRoute(req, res, p, url) {
  const ip = clientIp(req);
  const lesen = req.method === 'GET' || req.method === 'HEAD';
  // --- öffentliche Liste: freigegebene Einträge, sortiert (beliebt | neu), seitenweise (von, anzahl ≤ 24)
  if (p === '/api/galerie') {
    if (!lesen) return methodeFalsch(res, 'GET, HEAD');
    const sort = url.searchParams.get('sort') === 'neu' ? 'neu' : 'beliebt';
    const von = ganzzahl(url.searchParams.get('von'), 0, 100000, 0), anzahl = ganzzahl(url.searchParams.get('anzahl'), 1, GALERIE_SEITE_MAX, 12);
    const u = userFromReq(req);
    // ?ersteller=<Kennung>: nur die Entwürfe einer Person (Ersteller-Seite /von/<Kennung>, „Mehr von …“) — mit Name und ggf. Empfehlungscode
    let ersteller = null;
    if (url.searchParams.has('ersteller')) {
      const info = erstellerInfo(erstellerMitKennung(url.searchParams.get('ersteller')));
      if (!info) return send(res, 404, { ok: false, code: 'ersteller', error: 'Diese Entwürfe gibt es nicht (mehr) in der Galerie.' });
      const k = erstellerMitKennung(info.kennung);
      ersteller = { kennung: info.kennung, name: info.name, anzahl: info.anzahl, ...(erstellerRef(k.id) ? { ref: erstellerRef(k.id) } : {}), eigene: !!u && u.id === k.id };
    }
    const liste = galerieLib.galerieSortieren(galerie.filter((e) => galerieSichtbar(e) && (!ersteller || e.ownerUserId === erstellerMitKennung(ersteller.kennung)?.id)), sort);
    return send(res, 200, { ok: true, sort, von, gesamt: liste.length, mehr: von + anzahl < liste.length, ...(ersteller ? { ersteller } : {}), eintraege: liste.slice(von, von + anzahl).map((e) => galerieFuerAlle(e, u)) });
  }
  // --- Konto: eigene Einträge
  if (p === '/api/galerie/meine') {
    if (!lesen) return methodeFalsch(res, 'GET, HEAD');
    const u = userFromReq(req);
    if (!u) return send(res, 401, { ok: false, code: 'anmelden', error: 'Nicht angemeldet' });
    const info = erstellerInfo(u);   // eigene Seite (/von/<Kennung>), sobald ein Entwurf freigegeben ist
    return send(res, 200, { ok: true, eintraege: galerie.filter((e) => e.ownerUserId === u.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).map(galerieMein),
      seite: info ? { url: `/von/${info.kennung}`, name: info.name, anzahl: info.anzahl } : null, empfehlung: !!erstellerRef(u.id) });
  }
  // --- Konto: Entwurf einreichen (nur mit bestätigter E-Mail-Adresse); wartet auf die Freigabe, der Shop bekommt eine Mail
  if (p === '/api/galerie/einreichen') {
    if (req.method !== 'POST') return methodeFalsch(res, 'POST');
    const u = userFromReq(req);
    if (!u) return send(res, 401, { ok: false, code: 'anmelden', error: 'Bitte melde dich an, um einen Entwurf in der Galerie zu zeigen.' });
    if (!u.emailVerifiedAt) return send(res, 403, { ok: false, code: 'bestaetigen', error: 'Bitte bestätige zuerst deine E-Mail-Adresse (Link aus der Willkommensmail, im Konto „Link erneut senden“) – dann kannst du Entwürfe in der Galerie zeigen.' });
    const b = await readJson(req, 640 * 1024);   // mit dem Bild des Entwurfs (JPEG, höchstens 400 KB)
    if (b.einverstanden !== true) return send(res, 400, { ok: false, feld: 'einverstanden', error: 'Bitte bestätige, dass du die Teilnahmebedingungen gelesen hast und einverstanden bist.' });
    const titel = galerieLib.titelAus(b.titel);
    if (titel.error) return send(res, 400, { ok: false, feld: 'titel', error: titel.error });
    const beschreibung = galerieLib.beschreibungAus(b.beschreibung);
    if (beschreibung.error) return send(res, 400, { ok: false, feld: 'beschreibung', error: beschreibung.error });
    const alias = galerieLib.aliasAus(b.alias);
    if (alias.error) return send(res, 400, { ok: false, feld: 'alias', error: alias.error });
    // öffentlicher Name wie im Empfehlungsprogramm: nicht der Shopname, keine Web-/E-Mail-Adressen (sähe sonst aus wie ein formsam-Entwurf)
    const aliasMarke = empf.aliasAus(alias.text, { marken: [BRAND] });
    if (aliasMarke.error) return send(res, 400, { ok: false, feld: 'alias', error: aliasMarke.error });
    const bild = galerieLib.galerieBildAus(b.bild);   // im Browser gerendertes Bild des Entwurfs (fehlt es: Vorschaubild des Codes)
    if (bild.error) return send(res, 400, { ok: false, feld: 'bild', error: bild.error });
    const cfg = b.config;
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg) || cfg.product !== 'vase') return send(res, 400, { ok: false, error: 'In der Galerie stehen nur Vasen aus dem Konfigurator.' });
    const k = pruefeKonfig(cfg, { farbeBekannt: (id) => (settings.colors || []).some((c) => c?.id === id && c.active) });
    if (k) return send(res, 400, { ok: false, error: `Dieser Entwurf lässt sich so nicht zeigen (${KONFIG_LABEL[k] || k}) – bitte lade die Seite neu und versuch es noch einmal.` });
    let dc;
    try { dc = designCode(cfg); } catch { return send(res, 400, { ok: false, error: 'Ungültiges Design' }); }
    const eigene = galerie.filter((e) => e.ownerUserId === u.id);
    // Ein Design steht höchstens einmal in der Galerie: eigene Doppelung, ein fremder oder ein formsam-Entwurf (sonst ließe sich ein
    // fremdes Design als eigenes zeigen und dafür Provision kassieren) — abgelehnte zählen nicht
    const gleich = galerieGleiche(galerieSig(dc.canon));
    if (gleich.some((e) => e.ownerUserId === u.id)) return send(res, 400, { ok: false, code: 'doppelt', error: 'Diesen Entwurf hast du schon eingereicht – du findest ihn in deinem Konto unter „Meine Entwürfe in der Galerie“.' });
    if (gleich.length) {
      const da = gleich.find(galerieSichtbar);
      return send(res, 400, { ok: false, code: 'vorhanden', error: `${da ? `Diesen Entwurf gibt es schon in der Galerie („${da.titel}“, ${galerieWer(da)}).` : 'Genau diesen Entwurf hat schon jemand eingereicht.'} Zeigen kannst du nur eigene Entwürfe – verändere ihn nach deinem Geschmack, dann klappt es.` });
    }
    if (eigene.filter((e) => e.status === 'wartet' || e.status === 'frei').length >= GALERIE_OFFEN_MAX) {
      return send(res, 400, { ok: false, code: 'voll', error: `Du hast schon ${GALERIE_OFFEN_MAX} Entwürfe in der Galerie oder in der Prüfung – zieh im Konto einen zurück, um einen neuen einzureichen.` });
    }
    // Bremsen: je Anschluss, je Konto (Tag) und insgesamt (Stunde) — erst die feste IP-Grenze, dann der Konto-Zähler
    if (forgotLimited(`galerie-einreichen-ip:${ip}`, GALERIE_EINREICHEN_IP_TAG, TAG_MS)) return send(res, 429, GEBREMST('morgen'));
    if (forgotLimited(`galerie-einreichen:${u.id}`, GALERIE_EINREICHEN_TAG, TAG_MS)) return send(res, 429, { ok: false, error: `Du kannst höchstens ${GALERIE_EINREICHEN_TAG} Entwürfe am Tag einreichen – bitte versuch es morgen noch einmal.` });
    if (forgotLimited('galerie-einreichen-alle', GALERIE_EINREICHEN_ALLE, STUNDE_MS)) return send(res, 429, GEBREMST());
    if (dc.isNew) { designs[dc.code] = { config: dc.canon, createdAt: Date.now(), loads: 0 }; await saveDesigns(); }
    const jetzt = new Date().toISOString();
    const e = { id: newGalerieId(), code: dc.code, titel: titel.text, beschreibung: beschreibung.text, alias: alias.text, ownerUserId: u.id, status: 'wartet', ablehnGrund: '',
      hervorgehoben: false, sort: 0, bild: null, likes: 0, bestellt: 0, createdAt: jetzt, freigegebenAt: null, einverstandenAt: jetzt, einverstandenFassung: galerieLib.EINWILLIGUNG_FASSUNG };
    galerie.push(e);
    erstellerKennung(u.id, { anlegen: true });   // Ersteller-Seite /von/<Kennung> (öffentlich erst mit dem ersten freigegebenen Entwurf)
    // Bild fest am Eintrag: das mitgeschickte, sonst eine Kopie des Vorschaubilds des Codes; ohne Bild wartet der Eintrag (der Admin wählt eins)
    try { if (bild.jpeg) await galerieBildSchreiben(e, bild.jpeg); else await galerieBildVomCode(e); } catch (err) { console.error(`Galerie: Bild zu ${e.id} nicht gespeichert:`, err?.message || err); }
    await saveGalerie();
    console.log(`🖼️  Galerie: Entwurf ${e.id} (${e.code}) eingereicht – wartet auf Freigabe`);
    send(res, 200, { ok: true, eintrag: galerieMein(e) });
    return galerieMailAdmin(e, u).catch((err) => console.error(`Galerie-Meldung ${e.id} nicht eingereiht:`, err?.message || err));
  }
  // --- einzelner Eintrag (?entwurf=<id>), Herz, Zurückziehen
  const m = p.match(/^\/api\/galerie\/([A-Za-z0-9]{8})(?:\/(like|zurueckziehen|bild))?$/);
  if (m) {
    const id = galerieIdAus(m[1]);
    const e = id && galerie.find((x) => x.id === id);
    // Eigenes Bild des Eintrags: freigegeben für alle (öffentlich zwischengespeichert, höchstens 1 Stunde — ein versteckter Eintrag
    // verschwindet so bald auch aus Zwischenspeichern; die Adresse trägt ?v=<Zeitpunkt des Bildes>), sonst (wartet, abgelehnt, versteckt)
    // nur mit ?s=<Bildschlüssel> aus Konto bzw. Admin — ohne passenden Schlüssel 404 wie ohne Bild
    if (m[2] === 'bild') {
      if (!lesen) return methodeFalsch(res, 'GET, HEAD');
      let jpeg = null;
      const darf = galerieSichtbar(e) || bildSchluesselPasst(e, url.searchParams.get('s'));
      if (e?.bildAt && darf) { try { jpeg = await readFile(galerieBildDatei(e.id)); } catch { /* fehlt */ } }
      if (!jpeg) { res.writeHead(404, { 'Cache-Control': 'no-cache' }); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': jpeg.length, 'Cache-Control': galerieSichtbar(e) ? 'public, max-age=3600' : 'private, no-store' });
      return res.end(req.method === 'HEAD' ? undefined : jpeg);
    }
    const u = userFromReq(req);
    if (!m[2]) {
      if (!lesen) return methodeFalsch(res, 'GET, HEAD');
      if (!e || !galerieSichtbar(e)) return send(res, 404, { ok: false, error: 'Diesen Entwurf gibt es nicht (mehr) in der Galerie.' });
      return send(res, 200, { ok: true, eintrag: galerieFuerAlle(e, u, { mitRef: true }) });
    }
    if (req.method !== 'POST') return methodeFalsch(res, 'POST');
    if (m[2] === 'zurueckziehen') {
      if (!u) return send(res, 401, { ok: false, code: 'anmelden', error: 'Nicht angemeldet' });
      if (!e || e.ownerUserId !== u.id) return send(res, 404, { ok: false, error: 'Diesen Entwurf gibt es nicht (mehr) in deinem Konto.' });
      galerieEntfernen(e.id);
      console.log(`🖼️  Galerie: Entwurf ${e.id} von der Einreicherin zurückgezogen`);
      return send(res, 200, { ok: true });
    }
    // Herz: nur angemeldet, je Konto eines je Eintrag (an/aus), nicht für den eigenen Entwurf; gespeichert wird nur die Konto-ID
    const b = await kleinesJson(req);
    if (!u) return send(res, 401, { ok: false, code: 'anmelden', error: 'Bitte melde dich an, um einem Entwurf ein Herz zu geben.' });
    if (!e || !galerieSichtbar(e)) return send(res, 404, { ok: false, error: 'Diesen Entwurf gibt es nicht (mehr) in der Galerie.' });
    if (e.ownerUserId === u.id) return send(res, 400, { ok: false, code: 'eigener', error: 'Deinem eigenen Entwurf kannst du kein Herz geben.' });
    const liste = galerieLikes[e.id] || [];
    const hat = liste.includes(u.id);
    const an = typeof b.an === 'boolean' ? b.an : !hat;
    // Vergeben nur mit bestätigter Adresse (Wegwerf-Konten sollen die Rangfolge „Beliebt“ nicht bestimmen); Zurücknehmen geht immer
    if (an && !hat && !u.emailVerifiedAt) return send(res, 403, { ok: false, code: 'bestaetigen', error: 'Bitte bestätige zuerst deine E-Mail-Adresse (Link aus der Willkommensmail, im Konto „Link erneut senden“) – dann kannst du Herzen vergeben.' });
    if (forgotLimited(`galerie-like-ip:${ip}`, GALERIE_LIKE_IP, STUNDE_MS) || forgotLimited(`galerie-like:${u.id}`, GALERIE_LIKE_KONTO, STUNDE_MS)) return send(res, 429, GEBREMST());
    if (an !== hat) {
      const neu = an ? [...liste, u.id] : liste.filter((x) => x !== u.id);
      if (neu.length) galerieLikes[e.id] = neu; else delete galerieLikes[e.id];
      e.likes = neu.length;
      await saveGalerieLikes();
      saveGalerie().catch(speicherFehler('galerie.json'));
    }
    return send(res, 200, { ok: true, geliked: an, likes: e.likes });
  }
  // --- Admin: Liste samt Kontoangaben und Bildauswahl; Aktionen; Shop-Entwurf per Design-Code anlegen
  if (p === '/api/admin/galerie') {
    if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
    if (lesen) {
      const rang = { wartet: 0, frei: 1, versteckt: 2, abgelehnt: 3 };
      const liste = [...galerie].sort((a, b) => (rang[a.status] - rang[b.status]) || (a.status === 'wartet' ? String(a.createdAt).localeCompare(String(b.createdAt)) : String(b.createdAt).localeCompare(String(a.createdAt))));
      return send(res, 200, { ok: true, eintraege: liste.map(galerieAdminSicht), bilder: await galerieBildAuswahl() });
    }
    if (req.method !== 'POST') return methodeFalsch(res, 'GET, HEAD, POST');
    const b = await readJson(req, 16 * 1024);
    const e = galerie.find((x) => x.id === galerieIdAus(b.id));
    if (!e) return send(res, 404, { ok: false, error: 'Diesen Eintrag gibt es nicht (mehr) – bitte neu laden.' });
    const vorher = e.status;
    switch (b.aktion) {
      case 'freigeben': {
        if (!galerieSichtbar({ ...e, status: 'frei' })) return send(res, 400, { ok: false, error: 'Der Design-Code dieses Eintrags fehlt oder das Produkt ist nicht bestellbar.' });
        const schon = galerieGleiche(codeSig(e.code), e.id).find((x) => x.status === 'frei');
        if (schon) return send(res, 409, { ok: false, code: 'vorhanden', error: `Derselbe Entwurf steht schon in der Galerie: „${schon.titel}“ (${galerieWer(schon)}) – erst den verstecken oder diesen ablehnen.` });
        if (!galerieLib.galerieBild(e)) return send(res, 400, { ok: false, feld: 'bild', error: 'Dieser Entwurf hat noch kein Bild – bitte unter „Bearbeiten“ eines wählen (oder das Vorschaubild des Design-Codes übernehmen), dann freigeben.' });
        e.status = 'frei'; e.ablehnGrund = ''; e.freigegebenAt ||= new Date().toISOString();
        break;
      }
      case 'ablehnen': {
        const g = galerieLib.grundAus(b.grund);
        if (g.error) return send(res, 400, { ok: false, feld: 'grund', error: g.error });
        e.status = 'abgelehnt'; e.ablehnGrund = g.text; e.hervorgehoben = false;
        break;
      }
      case 'verstecken': {
        // Kunden-Entwurf ausblenden: nur mit Grund — er geht per Mail an die Einreicherin (/mitmachen § 7, Art. 17 DSA) und steht im Konto
        if (e.ownerUserId) {
          const g = galerieLib.grundAus(b.grund, 'fürs Ausblenden');
          if (g.error) return send(res, 400, { ok: false, feld: 'grund', error: g.error });
          if (vorher !== 'versteckt') e.ablehnGrund = g.text;
        }
        e.status = 'versteckt';
        break;
      }
      case 'bearbeiten': {
        const w = await galerieAdminWerte(b, { mitAlias: !!e.ownerUserId });
        if (w.error) return send(res, 400, { ok: false, error: w.error });
        const { bildVomCode, ...werte } = w.werte;
        // freigegeben heißt: mit Bild (wie bei der Freigabe) — „kein Bild“ nur, wenn das eigene Bild des Eintrags bleibt
        if (e.status === 'frei' && werte.bild === null && !bildVomCode && !e.bildAt) return send(res, 400, { ok: false, feld: 'bild', error: 'Ein freigegebener Entwurf braucht ein Bild – bitte eines aus der Liste wählen (oder das Vorschaubild des Design-Codes übernehmen), sonst erst verstecken.' });
        if (bildVomCode && !(await galerieBildVomCode(e))) return send(res, 400, { ok: false, feld: 'bild', error: 'Für diesen Design-Code gibt es kein Vorschaubild – bitte ein Bild aus der Liste wählen.' });
        Object.assign(e, werte);
        if (e.label === '') delete e.label;
        break;
      }
      case 'loeschen': {
        // Kunden-Entwurf löschen: nur mit Grund, er geht per Mail an die Einreicherin (/mitmachen § 7, Art. 17 DSA) — eine noch wartende
        // Einreichung bekommt die Ablehnungs-Mail, eine schon abgelehnte keine zweite Begründung (sie hat ihre schon)
        let g = null;
        if (e.ownerUserId && vorher !== 'abgelehnt') {
          g = galerieLib.grundAus(b.grund, 'fürs Entfernen');
          if (g.error) return send(res, 400, { ok: false, feld: 'grund', error: g.error });
        }
        galerieEntfernen(e.id);
        console.log(`🖼️  Galerie: Eintrag ${e.id} von ${adminName(req)} gelöscht`);
        send(res, 200, { ok: true, geloescht: true });
        if (g) await galerieMailEntscheidung({ ...e, ablehnGrund: g.text }, vorher === 'wartet' ? 'abgelehnt' : 'entfernt').catch((err) => console.error(`Galerie-Mail ${e.id}:`, err?.message || err));
        return;
      }
      default: return send(res, 400, { ok: false, error: 'Unbekannte Aktion (freigeben | ablehnen | verstecken | bearbeiten | loeschen)' });
    }
    // Freigegeben → versteckt/abgelehnt: neuer Bildschlüssel — alte Bildadressen (auch mit früherem ?s=) gelten nicht mehr
    if (vorher === 'frei' && e.status !== 'frei' && e.bildAt) e.bildSchluessel = neuerBildSchluessel();
    await saveGalerie();
    if (e.status !== vorher) console.log(`🖼️  Galerie: Eintrag ${e.id} von ${adminName(req)} ${{ frei: 'freigegeben', abgelehnt: 'abgelehnt', versteckt: 'versteckt' }[e.status] || e.status}`);
    else if (b.aktion === 'bearbeiten') console.log(`🖼️  Galerie: Eintrag ${e.id} von ${adminName(req)} bearbeitet`);
    send(res, 200, { ok: true, eintrag: galerieAdminSicht(e) });
    // Mail an die Einreicherin: Freigabe einmal (nicht beim erneuten Einblenden), Ablehnung bei jedem Wechsel nach „abgelehnt“
    if (b.aktion === 'freigeben' && vorher !== 'frei' && e.ownerUserId && !e.freigabeMailAt) {
      e.freigabeMailAt = new Date().toISOString();
      saveGalerie().catch(speicherFehler('galerie.json'));
      await galerieMailEntscheidung(e, 'frei').catch((err) => console.error(`Galerie-Mail ${e.id}:`, err?.message || err));
    }
    if (b.aktion === 'ablehnen' && vorher !== 'abgelehnt') await galerieMailEntscheidung(e, 'abgelehnt').catch((err) => console.error(`Galerie-Mail ${e.id}:`, err?.message || err));
    // Ausblenden eines freigegebenen Kunden-Entwurfs: Begründung per Mail (Art. 17 DSA) — nur beim Wechsel von „frei“ (eine wartende
    // Einreichung, die nie öffentlich war, versteckt der Admin ohne Mail; sie erscheint im Konto als „versteckt“ mit Grund)
    if (b.aktion === 'verstecken' && vorher === 'frei' && e.ownerUserId) await galerieMailEntscheidung(e, 'versteckt').catch((err) => console.error(`Galerie-Mail ${e.id}:`, err?.message || err));
    return;
  }
  if (p === '/api/admin/galerie-neu') {
    if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
    if (req.method !== 'POST') return methodeFalsch(res, 'POST');
    const b = await readJson(req, 16 * 1024);
    const code = typeof b.code === 'string' ? normalizeCode(b.code) : '';
    const d = code ? designs[code] : null;
    if (!d) return send(res, 404, { ok: false, feld: 'code', error: 'Diesen Design-Code gibt es nicht – bitte prüfen.' });
    if (!produktAktiv(d.config?.product || 'vase') || d.config?.product !== 'vase') return send(res, 400, { ok: false, feld: 'code', error: 'In der Galerie stehen nur Vasen.' });
    const gleich = galerieGleiche(codeSig(code));
    if (gleich.length) return send(res, 400, { ok: false, feld: 'code', error: `Diesen Entwurf gibt es schon in der Galerie: „${gleich[0].titel}“ (${galerieWer(gleich[0])}, ${galerieLib.STATUS_LABEL[gleich[0].status] || gleich[0].status}).` });
    const w = await galerieAdminWerte({ titel: b.titel, beschreibung: b.beschreibung ?? '', ...(b.bild !== undefined ? { bild: b.bild } : {}), ...(b.sort !== undefined ? { sort: b.sort } : {}), ...(b.hervorgehoben !== undefined ? { hervorgehoben: b.hervorgehoben } : {}) });
    if (w.error) return send(res, 400, { ok: false, error: w.error });
    const jetzt = new Date().toISOString();
    const e = { id: newGalerieId(), code, titel: w.werte.titel, beschreibung: w.werte.beschreibung || '', alias: null, ownerUserId: null, status: 'frei', ablehnGrund: '',
      hervorgehoben: !!w.werte.hervorgehoben, sort: w.werte.sort ?? 0, bild: w.werte.bild ?? null, likes: 0, bestellt: 0, createdAt: jetzt, freigegebenAt: jetzt };
    // Ohne gewähltes Bild: das Vorschaubild des Codes, kopiert (steht sofort öffentlich — ohne Bild kein Eintrag)
    if (!e.bild && !(await galerieBildVomCode(e))) return send(res, 400, { ok: false, feld: 'bild', error: 'Für diesen Design-Code gibt es noch kein Vorschaubild – bitte ein Bild wählen oder den Code einmal im Shop öffnen (dann entsteht es).' });
    galerie.push(e);
    await saveGalerie();
    console.log(`🖼️  Galerie: formsam-Entwurf ${e.id} (${code}) von ${adminName(req)} angelegt`);
    return send(res, 200, { ok: true, eintrag: galerieAdminSicht(e) });
  }
  return false;
}

/** Seiten der Galerie: /entwuerfe (Startseite, js/galerie.js springt zum Bereich), Teilen-Seiten /e/<id> und Ersteller-Seiten /von/<Kennung> → false, wenn nicht zuständig */
async function galerieSeite(req, res, p, url) {
  if (p === '/entwuerfe/') { res.writeHead(301, { Location: `/entwuerfe${url.search}`, 'Cache-Control': 'no-cache' }); return res.end(); }
  if (p === '/entwuerfe') {
    const sp = startseite();
    if (!sp) return false;
    return sendeGepackt(req, res, 200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' }, 'startseite', sp.html, { etagBasis: sp.basis });
  }
  // Empfehlungscode für die Weiterleitung: ein gültiger ?ref an der aufgerufenen Adresse (jemand teilt mit seinem eigenen Link) geht vor,
  // sonst der des Erstellers, falls sein persönlicher Link gilt — geprüft wird er im Shop wie jeder ?ref-Link (und in der Kasse).
  // Ein ungültiger ?ref zählt in der Bremse gegen Code-Raten (EMPF_FEHL_*); ist sie erreicht, wird ?ref gar nicht mehr geprüft — gültig
  // und ungültig sehen dann gleich aus (es gilt der Code der Erstellerin)
  const refAus = (userId) => {
    if (!empfehlungAktiv()) return null;
    const roh = url.searchParams.get('ref');
    let ref = null;
    if (roh) {
      const ip = clientIp(req);
      if (!empfFehlGebremst(ip)) {
        const t = teilnehmerMitCode(roh);
        ref = t ? empfehlerVon(t.id, { link: true })?.code || null : null;
        if (!ref) empfFehlZaehlen(ip);
      }
    }
    return ref || erstellerRef(userId);
  };
  const vorschau = (html) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex, follow', 'Content-Length': Buffer.byteLength(html) });
    return res.end(req.method === 'HEAD' ? undefined : html);
  };
  const base = oeffentlicheAdresse();
  const mv = p.match(/^\/von\/([A-Za-z0-9]{8})\/?$/);
  if (mv) {
    const u = erstellerMitKennung(mv[1]);
    const info = erstellerInfo(u);
    if (!info) return sendNichtGefunden(req, res, p, url);
    const bild = galerieLib.galerieBild(info.eintraege[0]) || '/img/brand/og.jpg';
    return vorschau(galerieLib.erstellerSeite(info, { base, bild: `${base}${bild}`, bildLokal: bild, masse: await galerieBildMasse(info.eintraege[0], bild), ref: refAus(u.id) }));
  }
  const m = p.match(/^\/e\/([A-Za-z0-9]{8})\/?$/);
  if (!m) return false;
  const e = galerie.find((x) => x.id === galerieIdAus(m[1]));
  if (!e || !galerieSichtbar(e)) return sendNichtGefunden(req, res, p, url);
  const bild = galerieLib.galerieBild(e) || '/img/brand/og.jpg';   // ohne Bild (nur Handarbeit) das Vorschaubild der Startseite
  return vorschau(galerieLib.teilenSeite(e, { base, bild: `${base}${bild}`, bildLokal: bild, masse: await galerieBildMasse(e, bild), ref: refAus(e.ownerUserId) }));
}

const saveSessions = speicherKette(SESS_FILE, () => JSON.stringify(sessions));
// Kundenpasswörter: scrypt (64 Bytes, Salz je Konto), asynchron. Neue Passwörter: Text mit 8–200 Zeichen (bestehende kürzere
// gelten weiter). Bei unbekannter Adresse rechnet die Anmeldung einen Schein-Hash — die Antwortzeit verrät nicht, ob es das Konto gibt.
const hashPw = async (pw, salt, pruefung = false) => (await scryptAsync(pw, salt, 64, pruefung)).toString('hex');
const PW_MIN = 8, PW_MAX = 200;
const pwRegel = (pw) => (typeof pw === 'string' && pw.length >= PW_MIN && pw.length <= PW_MAX ? null : `Passwort: ${PW_MIN} bis ${PW_MAX} Zeichen`);
const SCHEIN_SALZ = crypto.randomBytes(16).toString('hex');
async function passwortStimmt(u, pw) {
  const text = typeof pw === 'string' && pw.length <= 1024 ? pw : '';
  const h = await hashPw(text, u?.salt || SCHEIN_SALZ, true);
  if (!u || !text || !/^[0-9a-f]{128}$/.test(String(u.hash || ''))) return false;
  return crypto.timingSafeEqual(Buffer.from(u.hash, 'hex'), Buffer.from(h, 'hex'));
}
const SESSIONS_JE_KONTO = 20;   // gleichzeitige Anmeldungen je Konto — darüber fallen die ältesten weg
function createSession(userId) {
  const token = crypto.randomBytes(24).toString('hex');
  sessions[token] = { userId, createdAt: Date.now() };
  const eigene = Object.entries(sessions).filter(([, x]) => x.userId === userId).sort((a, b) => a[1].createdAt - b[1].createdAt);
  for (const [t] of eigene.slice(0, Math.max(0, eigene.length - SESSIONS_JE_KONTO))) delete sessions[t];
  saveSessions().catch(speicherFehler('sessions.json'));
  return token;
}
/** Alle Anmeldungen eines Kontos beenden — außer der Kennung ausser (z. B. die eigene beim Passwortwechsel); → Anzahl */
function sitzungenBeenden(userId, ausser = null) {
  let n = 0;
  for (const [t, x] of Object.entries(sessions)) if (x.userId === userId && t !== ausser) { delete sessions[t]; n++; }
  return n;
}
function userFromReq(req) {
  const t = String(req.headers['x-auth'] || '');
  const s = t && Object.hasOwn(sessions, t) ? sessions[t] : null;
  if (!s) return null;
  // Abgelaufene Anmeldung (> 90 Tage) auch im laufenden Betrieb entfernen (so steht es in der Datenschutzerklärung)
  if (!(s.createdAt >= Date.now() - SESSION_TTL)) {
    delete sessions[t];
    saveSessions().catch(() => {});
    return null;
  }
  return users.find((u) => u.id === s.userId) || null;
}
// emailVerified: Adresse per Link bestätigt (user.emailVerifiedAt) — erst dann zeigt das Konto Gastbestellungen mit dieser Adresse
const publicUser = (u) => ({ name: u.name, email: u.email, address: u.address || null, emailVerified: !!u.emailVerifiedAt });
/**
 * Kontoname für Mails an die Kontoadresse (Willkommen, Passwort vergessen/geändert, Bestätigungslink: Anrede, Betreff, Empfängername):
 * nur, wenn er wie ein Name aussieht — bis 6 Wörter aus Buchstaben, Bindestrich, Apostroph, höchstens ein Punkt am Ende („Dr.“).
 * Sonst leer (→ „Hallo!“): Wer ein Konto mit fremder Adresse anlegt, darf darüber keinen eigenen Text (Links, Domains) verschicken.
 */
function kontoMailName(name) {
  const s = String(name || '').trim().replace(/ {2,}/g, ' ');
  const woerter = s.split(' ');
  return s.length <= 80 && woerter.length <= 6 && woerter.every((w) => /^\p{L}[\p{L}\p{M}'’-]*\.?$/u.test(w)) ? s : '';
}

// --- Passwort vergessen: Token nur als SHA-256-Hash im Konto, 60 Minuten gültig. user.reset = [{ hash, exp }, …] — die letzten
//   RESET_LINKS verschickten Links gelten (eine verspätete Mail oder ein Dritter, der neue Links anfordert, entwertet keinen gerade
//   angekommenen); ein erfolgreicher Reset entwertet alle. Ältere Konten haben noch ein einzelnes Objekt { hash, exp }.
const RESET_TTL = 60 * 60 * 1000;
const RESET_LINKS = 3;
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
/** Konto zu einem Mail-Token (field 'reset' = Passwort vergessen, 'verify' = E-Mail bestätigen) — nur gültige, nicht abgelaufene */
function userByToken(token, field) {
  const t = String(token || '');
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(t)) return null;
  const h = Buffer.from(sha256(t), 'hex');
  const now = Date.now();
  let found = null;
  for (const u of users) {   // alle Konten durchgehen (kein Abbruch → keine Zeitmessung möglich)
    for (const r of [].concat(u[field] || [])) {
      if (!r || !/^[0-9a-f]{64}$/.test(String(r.hash || ''))) continue;
      if (crypto.timingSafeEqual(h, Buffer.from(r.hash, 'hex')) && Number(r.exp) > now) found = u;
    }
  }
  return found;
}
const userByResetToken = (token) => userByToken(token, 'reset');

/**
 * Kundenkonto löschen (Kundin selbst oder Admin): Konto und alle Anmeldungen weg. Bestellungen bleiben wegen der
 * Aufbewahrungspflicht (Rechnungen, § 147 AO) erhalten, verlieren aber den Kontobezug (userId → null, Vermerk in der Historie).
 * → Zahl der Bestellungen, die zum Konto gehörten
 */
async function kontoLoeschen(u, wer) {
  await empfSperreMerken(u).catch(speicherFehler('empfehlung-sperren.json'));   // Empfehlungsprogramm: Sperre ohne Kontodaten behalten
  // Empfehlungsprogramm: Codes der Teilnahme (aktuell + alte) nie neu vergeben — nur als Prüfsumme, ohne Namen und E-Mail-Adresse
  const ue = u.empfehlung && typeof u.empfehlung === 'object' ? u.empfehlung : null;
  if (ue) await empfCodesSperren([ue.code, ...(Array.isArray(ue.alteCodes) ? ue.alteCodes : [])]).catch(speicherFehler('empfehlung-codes-alt.json'));
  const i = users.indexOf(u);
  if (i >= 0) users.splice(i, 1);
  sitzungenBeenden(u.id);
  await saveUsers();
  await saveSessions();
  let n = 0;
  for (const o of await listOrders()) {
    if (o.userId !== u.id) continue;
    const release = await lockOrder(o.orderId);
    try {
      const x = await readOrder(o.orderId);
      if (x.userId === u.id) {
        x.userId = null;
        addHistory(x, x.status, 'Kundenkonto gelöscht – die Bestellung bleibt (Aufbewahrungspflicht), ohne Kontobezug', 'system');
        await writeOrder(x);
        n++;
      }
    } catch (err) { console.error(`Konto ${u.id}: Bestellung ${o.orderId} nicht gelöst:`, err?.message || err); }
    finally { release(); }
  }
  // Entwürfe-Galerie: eigene Einträge (Anzeigename) und Herzen des Kontos entfernen — Bestellungen behalten ihr line.galerie
  const galerieWeg = galerieKontoWeg(u.id);
  console.log(`🗑️  Kundenkonto ${u.id} gelöscht (${wer}) – ${n} Bestellung(en) ohne Kontobezug${galerieWeg ? `, ${galerieWeg} Galerie-Entwurf/-Entwürfe entfernt` : ''}`);
  return n;
}
/** Datenauskunft zu einem Kundenkonto (Admin, Art. 15 DSGVO): Konto ohne Passwort-Hash, Anmeldungen, Bestellungen, Widerrufe, Anfragen
 *  (nur bei bestätigter Adresse) und Einträge im Mail-Protokoll an diese Adresse. Was nur über die E-Mail-Adresse zugeordnet ist (Gastbestellungen, Widerrufe, Mails dazu),
 *  gehört nur bei bestätigter Adresse dazu — wie im Konto; sonst könnte es jemand anderem gehören, der die Adresse wirklich hat. */
async function kontoExport(u, { inhaber = true } = {}) {
  const { salt, hash, reset, verify, ...konto } = u;
  const bestaetigt = !!u.emailVerifiedAt;
  const bestellungen = (await listOrders())
    .filter((o) => o.userId === u.id || (bestaetigt && String(o.customer?.email || '').trim().toLowerCase() === u.email)).map(ohneSchluessel)
    .map(ohneEmpfehlungDritter);   // Empfehlungsprogramm: keine Konto-ID/Provision der empfehlenden Person (Abschnitt „Empfehlungsprogramm“)
  const eigene = new Set([u.id, ...bestellungen.map((o) => o.orderId)]);
  const widerrufe = await withWiderrufe((l) => ({ result: l.filter((w) => w.email === u.email && (bestaetigt || eigene.has(w.orderId))) })).catch(() => []);
  for (const w of widerrufe) eigene.add(w.ref);
  const anfragen = bestaetigt ? await withAnfragen((l) => ({ result: l.filter((a) => a.email === u.email) })).catch(() => []) : [];
  let mails = [];
  try {
    mails = (await mailer.list({ limit: 100000 })).filter((m) => String(m.to || '').toLowerCase().split(/,\s*/).includes(u.email) && (bestaetigt || eigene.has(m.ref)))
      .map(({ createdAt, sentAt, subject, kind, status }) => ({ createdAt, sentAt, subject, kind, status }));
  } catch { /* Protokoll nicht lesbar → ohne Mails */ }
  // Empfehlungsprogramm: wer im Admin freigeschaltet bzw. beendet hat (Name der Mitarbeitenden) ist kein Datum der Kundin
  if (konto.empfehlung && typeof konto.empfehlung === 'object') {
    const { partner, partnerBeendet, ...ke } = konto.empfehlung;
    if (partner && typeof partner === 'object') { const { von, geaendertVon, ...pr } = partner; ke.partner = pr; } else if (partner !== undefined) ke.partner = partner;
    if (partnerBeendet && typeof partnerBeendet === 'object') { const { von, ...pb } = partnerBeendet; ke.partnerBeendet = { ...pb, ...(von === 'selbst' ? { selbst: true } : {}) }; }
    konto.empfehlung = ke;
  }
  return {
    exportiertAm: new Date().toISOString(), anbieter: settings.company?.name || BRAND,
    konto: { ...konto, emailBestaetigt: !!u.emailVerifiedAt },
    anmeldungen: Object.values(sessions).filter((x) => x.userId === u.id).map((x) => ({ seit: new Date(x.createdAt).toISOString() })),
    // Empfehlungsprogramm: eigene Auszahlungen und Summen der eigenen Provisionen (Teilnahme steht in konto.empfehlung). IBAN bzw.
    // PayPal-Adresse und Kontoinhaber nur, wenn der Inhaber die Auskunft holt — die Rolle „admin“ sieht sie auch im Bereich
    // „Empfehlungen“ nur maskiert (adminEmpfehlung); dann steht ein Hinweis in der Datei
    empfehlungAuszahlungen: auszahlungen.filter((a) => a.userId === u.id).map((a) => {
      if (inhaber || (!a.ziel && !a.kontoinhaber)) return a;
      const { ziel, kontoinhaber, ...rest } = a;
      return { ...rest, bankdaten: 'nur maskiert – IBAN bzw. PayPal-Adresse und Kontoinhaber stehen in der Auskunft, die der Inhaber herunterlädt' };
    }),
    ...(u.empfehlung ? { empfehlungSummen: summenFuer(u.id, await listOrders()) } : {}),
    bestellungen, widerrufe, anfragen, mails,
    galerie: galerieKontoExport(u.id),   // Entwürfe-Galerie: eigene Einträge und vergebene Herzen
  };
}

// --- E-Mail-Adresse bestätigen (Double-Opt-in): bei der Registrierung wird die Adresse nicht geprüft — wer sie nur eintippt,
//   darf keine fremden Gastbestellungen (Status, Sendungsnummer, Guthaben-Code, Altbestand-Rechnungen) sehen. Der Link aus der
//   Willkommensmail (bzw. „Link erneut senden“ im Konto) setzt user.emailVerifiedAt — aber nur zusammen mit der Anmeldung
//   in genau diesem Konto: Klickt die echte Inhaberin der Adresse den Link aus einer Mail, die jemand anderes mit ihrer
//   Adresse ausgelöst hat, bestätigt sie damit nicht das fremde Konto. Token als SHA-256-Hash (user.verify = { hash, exp }).
//   Ein Passwort-Reset über die Mail bestätigt die Adresse ebenfalls (er beweist den Zugriff aufs Postfach und löst alle
//   anderen Sitzungen). Bestehende Konten beginnen unbestätigt.
const VERIFY_TTL = VERIFY_TAGE * 864e5;
function newVerifyToken(u) {
  const token = crypto.randomBytes(24).toString('base64url');
  u.verify = { hash: sha256(token), exp: Date.now() + VERIFY_TTL };
  return token;
}
const verifyLinkFor = (token) => `${baseUrlFor(settings)}/?verify=${token}`;
// Bremsen (im Speicher): forgotLimited(key, max, fenster) zählt einen Versuch und meldet true, wenn schon max im Zeitfenster liegen;
// rateLimitReached(key, max, fenster) sieht nur nach (für Sperren, die nur Fehlgriffe zählen). Schlüssel je IP nutzen clientIp(),
// das IPv6 auf das /64-Netz kürzt. Jeder Schlüssel merkt sich sein Zeitfenster (Tagesgrenzen überleben das Aufräumen von
// 15-Minuten-Schlüsseln). Ein Neustart setzt alle Zähler zurück (bewusst: kein Angreifer kann den Shop neu starten).
// Speicher: Jede Bremse (Art = Teil vor dem ersten „:“, z. B. login, login-ip, admin-fehl, wartung) hat einen eigenen Speicher mit
// eigener Obergrenze (BREMSE_MAX_JE_ART), in der Reihenfolge der letzten Benutzung. Ist er voll, räumt die Art abgelaufene
// Schlüssel weg; reicht das nicht, verdrängt ein neuer Schlüssel den am längsten unbenutzten Zähler, der gerade NICHT sperrt.
// Nie verdrängt werden laufende Sperren (Treffer im Fenster ≥ Grenze) und feste Schlüssel ohne „:“ (Gesamtbremsen) — wer viele
// Adressen hat, kann so weder fremde Sperren aufheben noch neue Adressen aussperren (ein verdrängter Zähler unter der Grenze
// brächte ihm nicht mehr Versuche, als ihm die Adressen für die Flut ohnehin geben). Nur wenn alle Zähler einer Art gerade
// sperren, gilt ein neuer Schlüssel als gebremst. Schlüssel entstehen erst beim Zählen
// (rateLimitReached legt keine an), leere Schlüssel (bremseFrei nach einem richtigen Passwort) verschwinden sofort. Zusammengesetzte
// Schlüssel mit frei wählbarem Teil (login:<ip>|<mail>, mail:<mail>, register-mail:<mail> …) belegt ein Aufruf erst, wenn die
// Bremse je IP frei ist — eine IP legt so höchstens so viele an, wie ihre IP-Bremse Versuche zulässt.
// „Passwort vergessen“: 3 je E-Mail und 10 je IP in 15 Minuten (je IP großzügiger, damit ein Proxy ohne X-Forwarded-For nicht alle
// Kunden gemeinsam sperrt).
const FORGOT_IP_MAX = 10;
const BREMSE_MAX_JE_ART = 20000;
const STUNDE_MS = 3600e3;
const bremsen = new Map();   // Art → Map(Schlüssel → { win: Zeitfenster ms, max: Grenze, hits: [Zeitpunkte] }), zuletzt benutzt am Ende
const bremseArt = (key) => { const s = String(key); const i = s.indexOf(':'); return i < 0 ? s : s.slice(0, i); };
const bremseAufgeraeumt = new Map();   // Art → Zeitpunkt des letzten Aufräumens (höchstens alle 10 s, wenn sie voll ist)
/** abgelaufene Schlüssel (kein Treffer mehr im eigenen Fenster) einer Art entfernen */
function bremseAufraeumen(art, m, now = Date.now()) {
  bremseAufgeraeumt.set(art, now);
  for (const [k, v] of m) if (!v.hits.some((t) => now - t < v.win)) m.delete(k);
  if (!m.size) bremsen.delete(art);
}
/** Sperrt dieser Zähler gerade (Treffer im eigenen Fenster ≥ kleinste benutzte Grenze)? */
const bremseSperrt = (v, now) => v.hits.filter((t) => now - t < v.win).length >= (v.max ?? 1);
/**
 * Voller Speicher einer Art: abgelaufene Schlüssel wegräumen (höchstens alle 10 s), sonst den am längsten unbenutzten Zähler
 * verdrängen, der nicht sperrt und kein fester Schlüssel ist (geschützte rücken beim Suchen ans Ende). → true = jetzt ist Platz
 */
function bremseVerdraengen(art, m, now) {
  if (now - (bremseAufgeraeumt.get(art) || 0) > 10_000) {
    bremseAufraeumen(art, m, now);
    if (m.size < BREMSE_MAX_JE_ART) return true;
  }
  let n = 0;
  for (const [k, v] of m) {
    if (++n > 500) break;
    if (!k.includes(':') || bremseSperrt(v, now)) { m.delete(k); m.set(k, v); continue; }
    m.delete(k);
    return true;
  }
  return false;
}
function forgotLimited(key, max = 3, windowMs = 15 * 60 * 1000) {
  const now = Date.now(), art = bremseArt(key);
  let m = bremsen.get(art);
  const alt = m?.get(key);
  if (!alt) {
    if (max <= 0) return true;
    if (m && m.size >= BREMSE_MAX_JE_ART && !bremseVerdraengen(art, m, now)) {
      if (!forgotLimited.gemeldet?.has(art)) { (forgotLimited.gemeldet ||= new Set()).add(art); console.warn(`⚠️  Bremse „${art}“: Speicher voll (${BREMSE_MAX_JE_ART} Zähler, alle mit laufender Sperre) – neue Adressen werden gebremst, bis Sperren ablaufen`); }
      return true;
    }
    m = bremsen.get(art);   // das Aufräumen kann die (leere) Art entfernt haben
    if (!m) { m = new Map(); bremsen.set(art, m); }
    m.set(key, { win: windowMs, max, hits: [now] });
    return false;
  }
  m.delete(key); m.set(key, alt);   // zuletzt benutzt → ans Ende (verdrängt wird vorn)
  alt.max = Math.min(alt.max ?? max, max);
  const hits = alt.hits.filter((t) => now - t < Math.max(windowMs, alt.win));
  alt.win = Math.max(windowMs, alt.win);
  alt.hits = hits;
  if (hits.filter((t) => now - t < windowMs).length >= max) return true;
  hits.push(now);
  return false;
}
/** Nur nachsehen (ohne zu zählen, legt keinen Schlüssel an): ist das Limit für key im Zeitfenster erreicht? */
function rateLimitReached(key, max, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  return (bremsen.get(bremseArt(key))?.get(key)?.hits || []).filter((t) => now - t < windowMs).length >= max;
}
/**
 * Fehlversuch vorab belegen (Passwortprüfungen): zählt sofort, noch bevor die Prüfung (scrypt) fertig ist — sonst kämen parallel
 * abgeschickte Rateversuche alle an der Bremse vorbei, weil keiner fertig ist, wenn der nächste nachsieht. → Zeitpunkt des Eintrags
 * (für bremseFrei, wenn das Passwort stimmt) oder 0, wenn die Grenze schon erreicht ist (dann wird nichts belegt).
 */
function bremsePlatz(key, max, windowMs = 15 * 60 * 1000) {
  return forgotLimited(key, max, windowMs) ? 0 : (bremsen.get(bremseArt(key))?.get(key)?.hits.at(-1) || 0);
}
/** Belegten Platz zurückgeben (richtiges Passwort) — ein dadurch leerer Schlüssel verschwindet ganz */
function bremseFrei(key, t) {
  const art = bremseArt(key), m = bremsen.get(art), e = m?.get(key);
  const i = t && e ? e.hits.lastIndexOf(t) : -1;
  if (i >= 0) e.hits.splice(i, 1);
  if (e && !e.hits.length) { m.delete(key); if (!m.size) bremsen.delete(art); }
}
// Alle 10 Minuten abgelaufene Schlüssel aller Bremsen entfernen (hält den Speicher klein, ohne laufende Zähler anzufassen)
setInterval(() => { const now = Date.now(); for (const [art, m] of bremsen) bremseAufraeumen(art, m, now); }, 10 * 60e3).unref();
/**
 * Anmeldeversuch (Login, Passwort ändern, Konto löschen) in beiden Bremsen belegen — je IP und je IP + Konto → { frei() } oder null.
 * Erst die Bremse je IP (fester Schlüssel): Ist sie erreicht, entsteht für die frei wählbare Adresse gar kein Schlüssel — eine IP
 * legt so höchstens LOGIN_FEHL_IP Konto-Schlüssel je 15 Minuten an und kann keine fremden Zähler aus dem Speicher drängen.
 */
function anmeldePlatz(ip, mail) {
  const kk = `login:${ip}|${mail}`, ki = `login-ip:${ip}`;
  if (rateLimitReached(ki, LOGIN_FEHL_IP) || rateLimitReached(kk, LOGIN_FEHL_KONTO)) return null;
  const b = bremsePlatz(ki, LOGIN_FEHL_IP);
  if (!b) return null;
  const a = bremsePlatz(kk, LOGIN_FEHL_KONTO);
  if (!a) { bremseFrei(ki, b); return null; }
  return { frei: () => { bremseFrei(kk, a); bremseFrei(ki, b); } };
}
/**
 * Adresse für Bremsen: IPv4 (auch IPv4-mapped ::ffff:a.b.c.d) unverändert, IPv6 auf das /64-Netz gekürzt („2001:db8:1:2::/64“) —
 * ein gewöhnlicher Anschluss hat ein ganzes /64, sonst zählte jede seiner Adressen einzeln.
 */
function ipNetz(raw) {
  let ip = String(raw || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  const v4 = ip.match(/^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4) return v4[1];
  if (!ip.includes(':') || !/^[0-9a-f:.]+$/.test(ip)) return ip;
  ip = ip.replace(/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/, (_, a, b, c, d) => `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`);
  const teile = ip.split('::');
  if (teile.length > 2) return ip;
  const links = teile[0] ? teile[0].split(':') : [], rechts = teile[1] ? teile[1].split(':') : [];
  const gruppen = teile.length === 2 ? [...links, ...Array(Math.max(0, 8 - links.length - rechts.length)).fill('0'), ...rechts] : links;
  if (gruppen.length !== 8) return ip;
  return `${gruppen.slice(0, 4).map((g) => parseInt(g || '0', 16).toString(16)).join(':')}::/64`;
}
// X-Forwarded-For ist clientgesteuert — nur hinter eigenem Reverse-Proxy auswerten (TRUST_PROXY=1 = ein Proxy,
// der seinen Wert hinten anhängt); ohne Proxy zählt die Socket-Adresse. Ergebnis ist der Bremsen-Schlüssel (ipNetz).
const TRUST_PROXY = Math.max(0, parseInt(process.env.TRUST_PROXY || '0', 10) || 0);
function clientIp(req) {
  const ip = req.socket?.remoteAddress || '';
  if (!TRUST_PROXY) return ipNetz(ip);
  const list = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
  return ipNetz(list[list.length - TRUST_PROXY] || ip);
}
// Weitere Bremsen (Richtwerte; über der Grenze 429 mit Meldung, außer beim Widerruf — siehe dort)
const LOGIN_FEHL_KONTO = 10;    // falsche Passwörter je IP + Konto in 15 Minuten (kein Sperren des Kontos selbst: Fremde können
const LOGIN_FEHL_IP = 30;       //   den Inhaber nicht aussperren) — und je IP über alle Konten
const LOGIN_OK_IP = 60;         // gelungene Anmeldungen je IP in 15 Minuten (jede kostet eine scrypt-Rechnung)
const PW_WECHSEL_MAX = 5;       // Passwortwechsel je Konto und Stunde (jeder schickt eine Hinweis-Mail — die ist zusätzlich gedeckelt)
const REG_IP_MAX = 5;           // Registrierungen je IP und Stunde
const REG_MAIL_MAX = 3;         // Konten (= Willkommensmails) je Empfängeradresse und Tag
const REG_ALLE_MAX = 30;        // Willkommensmails insgesamt je Stunde (darüber entsteht das Konto ohne Mail)
const VERIFY_ALLE_MAX = 30;     // „Link erneut senden“ insgesamt je Stunde (darüber 429)
const WIDERRUF_MAIL_MAX = 3;    // Eingangsbestätigungen je Empfänger und Tag
const WIDERRUF_ALLE_MAX = 30;   // Eingangsbestätigungen insgesamt je Stunde (beides nur für nicht zugeordnete Widerrufe)
const WIDERRUF_BESTELLUNG_MAX = 5;   // Eingangsbestätigungen zugeordneter Widerrufe je Bestellung und Tag
const KASSE_IP_MAX = 20;        // neue Kassen (Bestellungen, PayPal-Zahlungen) je IP und Stunde
const DESIGN_IP_MAX = 300;      // neue Design-Codes je IP und Stunde — der Konfigurator speichert bei jeder Code-Anzeige, normaler
const DESIGN_ALLE_MAX = 5000;   //   Gebrauch bleibt weit darunter; insgesamt je Stunde — darüber je IP nur noch DESIGN_IP_KNAPP
const DESIGN_IP_KNAPP = 30;
const THUMB_IP_MAX = 600;       // Vorschaubilder je IP und Stunde
const LISTE_IP_MAX = 30;        // neue Listen je IP und Stunde
const LISTE_AENDERN_IP_MAX = 600;   // Listen ändern/löschen je IP und Stunde
const CODE_FEHL_MAX = 60;       // unbekannte Design- bzw. Listen-Codes je IP in 15 Minuten (Tippfehler bleiben weit darunter)
const UPLOAD_IP_BYTES = 4e9;    // Modelldateien je IP und Stunde (Bytes) — 20 Positionen der größten Konfiguration ≈ 2,5 GB
const LOGIN_GEBREMST = { ok: false, error: 'Zu viele Fehlversuche – bitte in 15 Minuten noch einmal versuchen oder „Passwort vergessen?“ nutzen.' };
const LOGIN_VIELE = { ok: false, error: 'Sehr viele Anmeldungen von deinem Anschluss – bitte in 15 Minuten noch einmal versuchen.' };
const GEBREMST = (wann = 'in einer Stunde') => ({ ok: false, error: `Zu viele Anfragen von deinem Anschluss – bitte ${wann} noch einmal versuchen.` });
/**
 * Unbekannter Design- bzw. Listen-Code (art 'design' | 'liste'): Fehlgriff je IP zählen (wie ORDER_MISS_MAX bei Bestellnummern) →
 * 404 mit fehler (null = ohne Inhalt, Vorschaubild), ab CODE_FEHL_MAX in 15 Minuten 429 — bekannte Codes zählen nie.
 */
function codeFehlgriff(req, res, art, fehler) {
  if (forgotLimited(`${art}-fehl:${clientIp(req)}`, CODE_FEHL_MAX)) return send(res, 429, GEBREMST('in 15 Minuten'));
  if (fehler === null) { res.writeHead(404, { 'Cache-Control': 'no-cache' }); return res.end(); }
  return send(res, 404, { ok: false, error: fehler });
}

// ---------------------------------------------------------------------------
// Wartungsmodus (settings.wartung): vor dem ganzen Shop steht eine Seite mit Zugangskennwort. Wer es kennt, bekommt ein
// Cookie (30 Tage) und sieht den Shop normal — so lässt sich die Seite vor dem Start ansehen und testen.
// Kennwort nur als scrypt-Hash; das Cookie trägt sein Ablaufdatum und einen HMAC über Hash + Ablauf → es gilt höchstens
// 30 Tage, ein neues Kennwort macht alle Freigaben ungültig.
// Frei bleiben die Wartungsseite selbst, ihre Schriften/Logos, das Favicon und sw.js (damit der Service Worker aktualisieren
// kann) — und alles, was Besucher und Bestandskunden auch in der Wartung brauchen: Rechtsseiten samt Widerrufsfunktion
// (POST /api/widerruf, § 356a BGB), Beleg-Abrufe aus Mails und Konto (/orders/<ID>/rechnung|gutschrift|storno.html|pdf —
// der Schlüssel wird wie sonst im Handler geprüft) und /robots.txt („Disallow: /“). Sonst bekommen API-Aufrufe 503.
// Pfade mit kodiertem Schrägstrich, Backslash oder ..-Segment lehnt das Tor mit 400 ab (sonst hinter /fonts/ jede Datei).
// Ein- und ausschalten: Admin → System, oder auf dem Server  node tools/wartung.mjs an <kennwort> | aus | status
// ---------------------------------------------------------------------------
const WARTUNG_COOKIE = 'fs_zugang';
const WARTUNG_TAGE = 30;
// Manifest und App-Icons holt der Browser ohne Cookies (anonymous) → müssen frei sein, sonst 503 nach dem Freischalten
const WARTUNG_FREI = new Set(['/__wartung', '/favicon.ico', '/sw.js', '/manifest.webmanifest']);
const WARTUNG_FREI_PREFIX = ['/img/brand/', '/img/icons/', '/fonts/'];
const WARTUNG_FREI_BELEG = /^\/orders\/[^/]+\/(rechnung|gutschrift|storno)\.(html|pdf)$/;
/** Ohne Freigabe erreichbar? (Rechtsseiten mit und ohne / am Ende — LEGAL_ROUTES steht unten bei den Rechtsseiten) */
function wartungFrei(req, p) {
  if (WARTUNG_FREI.has(p) || WARTUNG_FREI_PREFIX.some((x) => p.startsWith(x)) || p === '/robots.txt') return true;
  if (req.method === 'POST') return p === '/api/widerruf';
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const m = p.match(/^\/([a-z]+)\/?$/);
  return !!(m && LEGAL_ROUTES.includes(m[1])) || WARTUNG_FREI_BELEG.test(p);
}
/** Pfad taugt für die Freigabe-Prüfung: keine kodierten Schrägstriche, kein Backslash/NUL, bereits normalisiert (kein .., //, /./) */
const wartungPfadOk = (url, p) => !/%2f|%5c/i.test(url.pathname) && !/[\\\0]/.test(p) && path.posix.normalize(p) === p;
const wartungAktiv = () => !!(settings.wartung?.aktiv && settings.wartung?.hash && settings.wartung?.secret);
/** Signatur des Freigabe-Cookies: HMAC über Kennwort-Hash und Ablauf (Sekunden seit 1970) */
const wartungSig = (exp) => crypto.createHmac('sha256', settings.wartung.secret).update(`zugang|${settings.wartung.hash}|${exp}`).digest('base64url');
/** Cookie-Wert „<Ablauf>.<Signatur>“ — Cookies im alten Format (nur HMAC, ohne Ablauf) gelten nicht mehr */
const wartungToken = () => { const exp = Math.floor(Date.now() / 1000) + WARTUNG_TAGE * 86400; return `${exp}.${wartungSig(exp)}`; };
function cookieWert(req, name) {
  for (const teil of String(req.headers.cookie || '').split(';')) {
    const i = teil.indexOf('=');
    if (i > 0 && teil.slice(0, i).trim() === name) { try { return decodeURIComponent(teil.slice(i + 1).trim()); } catch { return ''; } }
  }
  return '';
}
function wartungFreigegeben(req) {
  const m = /^(\d{9,11})\.([A-Za-z0-9_-]{43})$/.exec(cookieWert(req, WARTUNG_COOKIE));
  if (!m || Number(m[1]) * 1000 <= Date.now()) return false;
  const c = Buffer.from(m[2]), t = Buffer.from(wartungSig(m[1]));
  return c.length === t.length && crypto.timingSafeEqual(c, t);
}
/** Kennwort → 'scrypt$salt$hash' (auch tools/wartung.mjs nutzt dieses Format) */
function wartungHash(kennwort) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `scrypt$${salt}$${crypto.scryptSync(String(kennwort), salt, 32).toString('hex')}`;
}
/**
 * Kennwort am Tor prüfen → true | false | 'ueberlast'. scrypt asynchron über die gemeinsame Prüf-Warteschlange (pruefPlatz je
 * Anschluss bzw. /48, scryptAsync mit SCRYPT_PARALLEL) — scryptSync hielt je Versuch rund 25 ms den ganzen Shop an, viele Adressen
 * konnten so auch Rechtsseiten und Widerruf lahmlegen. Über 200 Zeichen (gesetzt werden höchstens 100) → falsch ohne Rechnung.
 */
async function wartungKennwortStimmt(kennwort, ip) {
  const [art, salt, hex] = String(settings.wartung?.hash || '').split('$');
  if (art !== 'scrypt' || !salt || !hex) return false;
  if (String(kennwort).length > 200) return false;
  const platz = await pruefPlatz(ip);
  if (!platz) return 'ueberlast';
  try {
    const a = await scryptAsync(String(kennwort), salt, 32, true), b = Buffer.from(hex, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch (err) {
    if (err?.code === 'ueberlast') return 'ueberlast';
    throw err;
  } finally { platz(); }
}
// HTTPS direkt oder hinter dem eigenen Reverse-Proxy (TRUST_PROXY) → Cookie mit Secure
const istHttps = (req) => !!req.socket?.encrypted || (TRUST_PROXY > 0 && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase() === 'https');
const wartungCookie = (req) => `${WARTUNG_COOKIE}=${wartungToken()}; Path=/; Max-Age=${WARTUNG_TAGE * 86400}; HttpOnly; SameSite=Lax${istHttps(req) ? '; Secure' : ''}`;
// Ziel nach dem Freischalten: nur Pfade dieser Seite — kein //host, kein Schema, keine Steuer- oder Leerzeichen (Browser
// entfernen Tabs: aus „/<Tab>/evil.example“ würde „//evil.example“); aufgelöst gegen eine feste Basis bleibt der Host gleich.
// Das Ergebnis wird noch einmal geprüft: Punktsegmente ergeben nach dem Auflösen sonst wieder „//host“ („/.//evil.example“).
const ZIEL_PFAD = /^\/(?![/\\])[\x21-\x7e]*$/;
function wartungZiel(z) {
  if (typeof z !== 'string' || z.length >= 500 || !ZIEL_PFAD.test(z)) return '/';
  let u;
  try { u = new URL(z, 'http://formsam.invalid'); } catch { return '/'; }
  if (u.origin !== 'http://formsam.invalid') return '/';
  const ziel = u.pathname + u.search;
  return ZIEL_PFAD.test(ziel) && !ziel.startsWith('/__wartung') ? ziel : '/';
}
// Sperre nach 10 Fehlversuchen je IP in 15 Minuten: danach prüft das Tor ein Kennwort dieser IP nur noch nach einer Pause,
// die mit jeder Prüfung wächst (30 s, 60 s, 120 s … höchstens 5 Minuten; vergessen nach einer Stunde Ruhe oder beim richtigen
// Kennwort). Raten bleibt so etwa so langsam wie mit fester Sperre, wer das richtige Kennwort hat (z. B. hinter derselben
// Adresse wie ein Rater), kommt nach kurzer Wartezeit trotzdem hinein. WARTUNG_BREMSE_S ändert die Grundpause (nur für Prüfskripte).
// Dieselbe Sperre auch je IPv6-/48 (WARTUNG_FEHL_48) — und liegen insgesamt WARTUNG_FEHL_GESAMT Fehlversuche im Fenster (verteiltes
// Raten aus vielen Netzen), hat jede IP vor der Sperre nur noch einen Versuch. Jede Prüfung wird schon beim Start gezählt (bremsePlatz)
// und bei richtigem Kennwort wieder freigegeben: parallel abgeschickte Versuche kommen so nicht an der Grenze vorbei.
const WARTUNG_BREMSE_MS = (Math.max(1, parseInt(process.env.WARTUNG_BREMSE_S || '30', 10) || 30)) * 1000;
const WARTUNG_BREMSE_MAX_MS = 10 * WARTUNG_BREMSE_MS;   // 5 Minuten
const WARTUNG_BREMSE_RUHE_MS = 60 * 60 * 1000;
const WARTUNG_FEHL_IP = 10, WARTUNG_FEHL_48 = 30, WARTUNG_FEHL_GESAMT = 300;   // je 15 Minuten
const wartungGeprueft = new Map();   // Schlüssel wartung:<IP> → { t: letzte Prüfung während der Sperre, n: Zahl dieser Prüfungen }
/** Pause nach der n-ten Prüfung während der Sperre */
const wartungPause = (n) => Math.min(WARTUNG_BREMSE_MS * 2 ** Math.max(0, n - 1), WARTUNG_BREMSE_MAX_MS);
const wartungDauer = (sek) => (sek >= 90 ? `${Math.ceil(sek / 60)} Minuten` : sek === 1 ? '1 Sekunde' : `${sek} Sekunden`);
let wartungLogo = '';
try { wartungLogo = readFileSync(path.join(PUBLIC, 'img/brand/formsam-logo.svg'), 'utf8').replace(/<title>.*?<\/title>/, '').replace('<svg ', '<svg class="logo" aria-label="formsam" '); } catch { /* Logo fehlt → nur Text */ }
function wartungSeite(res, code, { fehler = '', ziel = '/', warten = 0 } = {}) {
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>formsam – bald für dich da</title><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#f4efe7">
<link rel="icon" href="/img/brand/favicon.svg" type="image/svg+xml"><link rel="icon" href="/favicon.ico" sizes="any">
<style>
@font-face{font-family:Fraunces;src:url(/fonts/fraunces-latin.woff2) format('woff2');font-weight:300 900;font-display:swap}
@font-face{font-family:Inter;src:url(/fonts/inter-latin.woff2) format('woff2');font-weight:100 900;font-display:swap}
:root{color-scheme:light dark;--bg:#f4efe7;--ink:#211d18;--soft:#6b6258;--line:#e2d9cb;--card:#fbf8f2;--acc:#c86f4a;--acc-t:#9e4f2c}
@media (prefers-color-scheme:dark){:root{--bg:#17130f;--ink:#f0e9dc;--soft:#b9ad9c;--line:#3a332b;--card:#211c17;--acc-t:#e3a07f}.logo path[fill="#211d18"]{fill:#f0e9dc}}
*{box-sizing:border-box}html,body{margin:0;min-height:100%}
body{display:flex;align-items:center;justify-content:center;min-height:100vh;padding:28px 20px;background:var(--bg);color:var(--ink);font:400 15px/1.6 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
main{width:100%;max-width:440px;text-align:center}
.logo{width:210px;height:auto;display:block;margin:0 auto 34px}
h1{font:500 32px/1.15 Fraunces,Georgia,serif;letter-spacing:-.02em;margin:0 0 12px}
h1 em{color:var(--acc-t);font-style:italic}
p{margin:0 0 26px;color:var(--soft)}
form{display:flex;gap:8px;background:var(--card);border:1px solid var(--line);border-radius:999px;padding:6px}
input{flex:1;min-width:0;border:0;background:transparent;color:var(--ink);font:500 16px Inter,system-ui,sans-serif;padding:10px 14px;outline:none}
button{border:0;border-radius:999px;background:var(--ink);color:var(--bg);font:600 14px Inter,system-ui,sans-serif;padding:10px 20px;cursor:pointer}
input:focus{outline:none}form:focus-within{border-color:var(--acc);box-shadow:0 0 0 3px color-mix(in srgb,var(--acc) 25%,transparent)}button:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.err{color:#b3261e;font-size:13px;margin:12px 0 0}
@media (prefers-color-scheme:dark){.err{color:#ffb4ad}}
small{display:block;margin-top:34px;color:var(--soft);font-size:12px;letter-spacing:.04em}
.recht{margin-top:14px;font-size:12px}.recht a{color:var(--soft);text-underline-offset:.16em;margin:0 6px}.recht a:hover{color:var(--ink)}
</style></head><body><main>
${wartungLogo || '<div style="font:600 34px Fraunces,Georgia,serif;margin-bottom:30px">formsam</div>'}
<h1>Gleich geht’s los.<br><em>Wir arbeiten noch an der Seite.</em></h1>
<p>formsam ist bald für dich da: Vasen, die du selbst gestaltest. Mit dem Zugangskennwort kannst du schon jetzt hineinsehen.</p>
<form method="post" action="/__wartung" autocomplete="off">
<input type="hidden" name="ziel" value="${esc(ziel)}">
<label for="kw" style="position:absolute;left:-9999px">Zugangskennwort</label>
<input id="kw" name="kennwort" type="password" inputmode="text" placeholder="Zugangskennwort" required autofocus>
<button type="submit">Ansehen</button>
</form>
${fehler ? `<p class="err" role="alert">${esc(fehler)}</p>` : ''}
<small>Sorgsam geformt. Auf dich zugeschnitten.</small>
<nav class="recht" aria-label="Rechtliches"><a href="/impressum">Impressum</a><a href="/datenschutz">Datenschutz</a><a href="/widerruf#widerrufen">Vertrag widerrufen</a></nav>
</main></body></html>`;
  res.writeHead(code, {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow',
    'X-Formsam-Wartung': '1', ...(code === 503 ? { 'Retry-After': String(warten > 0 ? warten : 3600) } : warten > 0 ? { 'Retry-After': String(warten) } : {}),
  });
  res.end(html);
}
/** Vor jeder Anfrage: true = beantwortet (Wartungsseite, Login, Sperre), false = normal weiter */
async function wartungTor(req, res, p, url) {
  if (!wartungAktiv()) {
    if (p === '/__wartung') { res.writeHead(303, { Location: '/' }); res.end(); return true; }
    return false;
  }
  // Kodierte Schrägstriche, Backslash, ..-Segmente: kein legitimer Link sieht so aus → ablehnen statt am Tor vorbei
  if (!wartungPfadOk(url, p)) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Formsam-Wartung': '1' });
    res.end('Ungültige Adresse');
    return true;
  }
  if (p === '/__wartung' && req.method === 'POST') {
    const body = new URLSearchParams((await readBody(req, 8 * 1024)).toString('utf8'));
    const ziel = wartungZiel(body.get('ziel'));
    const ip = clientIp(req), key = `wartung:${ip}`, n48 = netz48(ip), k48 = n48 ? `wartung-48:${n48}` : null;
    const breit = rateLimitReached('wartung-alle', WARTUNG_FEHL_GESAMT), maxIp = breit ? 1 : WARTUNG_FEHL_IP;
    const gesperrt = rateLimitReached(key, maxIp) || (!!k48 && rateLimitReached(k48, WARTUNG_FEHL_48));
    let pause = 0;
    // Plätze vorab belegen (frei = richtiges Kennwort bzw. nicht geprüft → zurückgeben); während der Sperre zählt die Pause
    const belegt = gesperrt ? [] : [[key, bremsePlatz(key, maxIp)], ...(k48 ? [[k48, bremsePlatz(k48, WARTUNG_FEHL_48)]] : []), ['wartung-alle', bremsePlatz('wartung-alle', WARTUNG_FEHL_GESAMT)]];
    const freigeben = () => { for (const [k, t] of belegt) bremseFrei(k, t); };
    if (gesperrt) {
      const jetzt = Date.now();
      let g = wartungGeprueft.get(key);
      if (g && jetzt - g.t > WARTUNG_BREMSE_RUHE_MS) g = null;
      const warten = g ? Math.ceil((g.t + wartungPause(g.n) - jetzt) / 1000) : 0;
      if (warten > 0) { wartungSeite(res, 429, { fehler: `Zu viele Versuche – bitte warte ${wartungDauer(warten)} und gib das Kennwort dann noch einmal ein.`, ziel, warten }); return true; }
      g = { t: jetzt, n: (g?.n || 0) + 1 };
      wartungGeprueft.delete(key); wartungGeprueft.set(key, g);   // neu einreihen → bei Überlauf fliegen die ältesten raus
      if (wartungGeprueft.size > 5000) wartungGeprueft.delete(wartungGeprueft.keys().next().value);
      pause = Math.ceil(wartungPause(g.n) / 1000);
    }
    let stimmt;
    try { stimmt = await wartungKennwortStimmt(body.get('kennwort') || '', ip); } catch (err) { freigeben(); throw err; }
    if (stimmt === 'ueberlast') {   // nicht geprüft → kein Fehlversuch
      freigeben();
      wartungSeite(res, 503, { fehler: 'Gerade ist sehr viel los – bitte versuch es in einer Minute noch einmal.', ziel, warten: 60 });
      return true;
    }
    if (!stimmt) {
      // nur Fehlgriffe zählen (außerhalb der Sperre schon vorab belegt)
      if (gesperrt) { forgotLimited(key, maxIp); if (k48) forgotLimited(k48, WARTUNG_FEHL_48); forgotLimited('wartung-alle', WARTUNG_FEHL_GESAMT); }
      if (gesperrt) wartungSeite(res, 429, { fehler: `Das Kennwort stimmt nicht. Nach vielen Fehlversuchen geht der nächste Versuch erst in ${wartungDauer(pause)}.`, ziel, warten: pause });
      else wartungSeite(res, 401, { fehler: 'Das Kennwort stimmt nicht.', ziel });
      return true;
    }
    freigeben();
    wartungGeprueft.delete(key);
    res.writeHead(303, {
      Location: ziel, 'Cache-Control': 'no-store',
      'Set-Cookie': wartungCookie(req),
    });
    res.end();
    return true;
  }
  if (wartungFrei(req, p) || wartungFreigegeben(req)) {
    if (p === '/__wartung') { res.writeHead(303, { Location: '/' }); res.end(); return true; }
    return false;
  }
  if (p.startsWith('/api/')) {
    // bewusst ohne Retry-After: Werkzeuge mit automatischer Wiederholung (curl --retry, Überwachung) hielten sich daran und
    // warteten eine Stunde — auch wenn die Wartung längst vorbei ist; Seiten und Dateien behalten Retry-After 3600
    res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Formsam-Wartung': '1' });
    // code 'wartung': der Admin erkennt daran einen Tab ohne Freigabe-Cookie (eigene Meldung statt dieses Kundentexts)
    res.end(JSON.stringify({ ok: false, code: 'wartung', error: 'Wartungsmodus – bitte später noch einmal versuchen.' }));
    return true;
  }
  const seite = (req.method === 'GET' || req.method === 'HEAD') && (/text\/html/.test(String(req.headers.accept || '')) || !path.extname(p));
  if (seite) { wartungSeite(res, 503, { ziel: wartungZiel(url.pathname + url.search) }); return true; }
  res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Formsam-Wartung': '1', 'Retry-After': '3600' });
  res.end('Wartungsmodus');
  return true;
}

// ---------------------------------------------------------------------------
// E-Mail-Versand (lib/mailer.js + lib/mail-templates.js) — Protokoll in data/mail-outbox.json (Inhalte in data/mail-outbox/)
//   Hooks (unten): Bestellbestätigung + Admin-Kopie, Status-Mails, Reklamation, Widerruf, Willkommensmail.
//   Eine automatische Mail zu einer Bestellung reserviert vorher order.mailsSent[key] (key = 'bestaetigung' | Status |
//   'reklamation:<Phase>' | 'widerruf:<Referenz>') — so gibt es je Status nur eine automatische Mail, auch wenn er erneut gesetzt
//   wird, während die Zustellung noch wiederholt wird. Den Endstand meldet der Mailer (onFinal → mailErgebnis): zugestellt →
//   mailsSent[key] = Zustellzeit und Historie „E-Mail „…“ → …“; endgültig gescheitert oder Versand aus → Historie „nicht
//   zugestellt/nicht gesendet“, die Reservierung fällt weg (die Automatik greift später noch). Ebenso für Admin-Versand und Freitext.
// ---------------------------------------------------------------------------
const mailer = createMailer({
  dataDir: DATA, getSettings: () => settings, log: (m) => console.log('✉️ ', m),
  onFinal: (e) => mailErgebnis(e), rebuildable: (e) => mailNeuBaubar(e), rebuild: (e) => mailNeuBauen(e),
  // Zahlungserinnerung nie aus dem Speicher: Zahlstand, abgebrochene Kasse, eine je Tag und die Frist von heute gelten auch bei „Erneut“
  frischBauen: (e) => e.kind === 'zahlungserinnerung',
});
const MAIL_KEYS = ['enabled', 'host', 'port', 'secure', 'user', 'pass', 'from', 'fromName', 'replyTo', 'adminTo', 'adminCopy', 'autoStatusMails', 'publicUrl', 'allowSelfSigned'];
// isEmail kommt aus lib/eingaben.js (wie der Mailversand, aber linear und höchstens 254 Zeichen)
const customerAddress = (order) => ({ name: String(order.customer?.name || '').trim(), email: String(order.customer?.email || '').trim().toLowerCase() });
const httpError = (code, message) => Object.assign(new Error(message), { httpCode: code });
/**
 * Einstellungen fürs Admin-UI/Export: Geheimnisse maskiert (leer + …Set) — SMTP-Passwort, PayPal-Secret und Admin-Passwort verlassen den Server nie.
 * Die Kostensätze des Financial Deep Dive (settings.finanzen: Fixkosten, Material-, Versand- und Gebührensätze) nur mit mitFinanzen — im
 * Export (nur Inhaber); der Admin-Bereich lädt sie über /api/admin/finanzen (nur Inhaber), /api/admin/data sieht auch ein Mitarbeiter.
 */
const adminSettingsView = ({ mitFinanzen = false } = {}) => {
  const { adminKey, adminKeyHash, adminKeyPlatzhalter, adminsSync, rechtsangaben, finanzen, ...rest } = settings;
  return {
    ...rest,
    ...(mitFinanzen ? { finanzen } : {}),
    mail: { ...settings.mail, pass: '', passSet: !!settings.mail?.pass },
    paypal: { ...settings.paypal, secret: '', secretSet: !!settings.paypal?.secret },
    wartung: { aktiv: !!settings.wartung?.aktiv, kennwortGesetzt: !!settings.wartung?.hash }, // Hash/Schlüssel bleiben auf dem Server
  };
};

/** Bestellnummer zu einem Protokolleintrag (neu: orderId; ältere Einträge: ref = Bestellnummer) */
const mailOrderId = (e) => { const id = String(e?.orderId || e?.ref || ''); return /^(FS|OV)-[A-Z0-9-]+$/.test(id) ? id : ''; };
/** mailsSent-Schlüssel älterer Protokolleinträge (ohne key) aus der Mail-Art */
const mailKeyAlt = (kind) => (kind === 'bestaetigung' ? kind : /^status:/.test(kind || '') ? kind.slice(7) : /^reklamation:/.test(kind || '') ? kind : null);
/**
 * Mail zu einer Bestellung einreihen: mailsSent[key] vorher unter der Bestellsperre reservieren (Bestellung frisch gelesen, damit
 * parallele Aufrufe nicht zweimal senden). Ist der Schlüssel schon belegt (unterwegs oder zugestellt): nichts tun → null.
 */
async function queueOrderMail(order, key, msg) {
  let reserviert = null;
  if (key) {
    const release = await lockOrder(order.orderId);
    try {
      const o = await readOrder(order.orderId);
      if (o.mailsSent?.[key]) return null;
      reserviert = new Date().toISOString();
      o.mailsSent[key] = reserviert;
      await writeOrder(o);
    } finally { release(); }
  }
  return mailer.queue({ ref: order.orderId, ...msg, orderId: order.orderId, key, reserviert });
}
/** Endstand einer Mail an der Bestellung vermerken (Mailer → onFinal): Historie + mailsSent (siehe oben) */
async function mailErgebnis(e) {
  const orderId = mailOrderId(e);
  if (!orderId || /^admin-/.test(e.kind || '')) return;   // Meldungen an den Shop gehören nicht in die Bestellhistorie
  const key = e.key ?? mailKeyAlt(e.kind);
  const release = await lockOrder(orderId);
  try {
    let o;
    try { o = await readOrder(orderId); } catch { return; }
    if (e.status === 'gesendet') {
      if (key) o.mailsSent[key] = e.sentAt || new Date().toISOString();
      // Altbestand (e.vermerkt): der alte Code hat dieselbe Zeile schon beim Einreihen geschrieben — nicht doppelt
      const note = `E-Mail „${e.subject}“ → ${e.to}`;
      if (!(e.vermerkt && (o.history || []).some((h) => h?.note === note))) addHistory(o, o.status, note, 'mail');
    } else {
      if (key && e.reserviert && o.mailsSent[key] === e.reserviert) delete o.mailsSent[key];
      addHistory(o, o.status, e.status === 'deaktiviert'
        ? `E-Mail „${e.subject}“ an ${e.to} nicht gesendet: ${e.error || 'Versand aus'} – liegt im Versandprotokoll`
        : `E-Mail „${e.subject}“ an ${e.to} nicht zugestellt: ${e.error || 'Fehler'} – im Versandprotokoll erneut senden`, 'mail');
    }
    await writeOrder(o);
  } finally { release(); }
}
/**
 * Empfänger der Meldungen an den Shop: settings.mail.adminTo — auch mehrere Adressen (Komma/Semikolon); ungültige fallen weg,
 * bleibt keine übrig, die Firmen-Adresse. Leer = niemand.
 */
function adminEmpfaenger() {
  const list = addressList(String(mailSettings(settings.mail).adminTo || '').replace(/;/g, ',')).filter((a) => isEmail(a.email));
  if (list.length) return list;
  const co = String(settings.company?.email || '').trim().toLowerCase();
  return isEmail(co) ? [{ name: '', email: co }] : [];
}
/** Reply-To der Meldungen an den Shop = Adresse der Kundschaft („Antworten“ geht an sie, nicht an den Shop selbst); nur ASCII vor dem @ */
const antwortAn = (email) => { const e = String(email || '').trim(); return isEmail(e) && /^[\x21-\x7e]+@/.test(e) ? e : ''; };
/** Storno-Mail: Beträge wie die Stornorechnung (stornoBetraege) — schon erledigte Gutschrift und wieder freies Guthaben */
function stornoMailInfo(order) {
  const { gutschrift, guth } = stornoBetraege(order);
  return { gutschrift, gutschriftNo: gutschrift > 0 ? String(order.reklamation?.gutschriftNo || '') : '', guthaben: guth ? { code: guth.code, off: guth.off } : null };
}
/**
 * Zahlungserinnerung höchstens einmal je Kalendertag (deutsche Zeit): Uhrzeit der heutigen (zugestellten) Erinnerung, sonst ''.
 * erinnerungLaeuft = Bestellungen, deren Erinnerung gerade gesendet wird — so kommt bei Doppelklick oder zwei Admin-Tabs nur eine an.
 */
function erinnertHeute(order) {
  const z = order?.mailsSent?.zahlungserinnerung;
  const tag = (t) => new Date(t).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' });
  return z && tag(z) === tag(Date.now()) ? new Date(z).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }) : '';
}
const erinnerungLaeuft = new Map();   // orderId → wer gerade sendet ('senden' = Knopf im Drawer, sonst ID des Protokolleintrags bei „Erneut“)
// „Erneut“ im Versandprotokoll bei Mails, deren Inhalt nicht mehr gespeichert ist (zugestellt) oder deren Anhänge fehlen:
// aus Bestellung bzw. Widerruf neu erzeugen — wie „senden“ im Bestell-Drawer. Passwort-/Bestätigungslinks und Freitext nicht.
function mailNeuBaubar(e) {
  if (/^(bestaetigung|status:[a-z-]+|reklamation:[a-z]+|zahlungserinnerung|admin-neu)$/.test(e.kind || '')) return !!mailOrderId(e);
  if (/^(widerruf|admin-widerruf)$/.test(e.kind || '')) return /^WR-[A-Z0-9-]+$/.test(String(e.ref || ''));
  if (e.kind === 'admin-anfrage') return ANFRAGE_ID_RE.test(String(e.ref || ''));
  return false;
}
async function mailNeuBauen(e) {
  const baseUrl = baseUrlFor(settings);
  const kind = String(e.kind || '');
  if (kind === 'admin-anfrage') {
    const a = await withAnfragen((list) => ({ result: list.find((x) => x.id === e.ref) || null }));
    if (!a) throw new Error(`Anfrage ${e.ref} ist nicht mehr gespeichert`);
    return { to: adminEmpfaenger(), replyTo: antwortAn(a.email), ...adminAnfrage({ anfrage: a, settings, baseUrl }) };
  }
  if (kind === 'widerruf' || kind === 'admin-widerruf') {
    const w = await withWiderrufe((list) => ({ result: list.find((x) => x.ref === e.ref) || null }));
    if (!w) throw new Error(`Widerruf ${e.ref} ist nicht mehr gespeichert`);
    if (kind === 'widerruf') return { to: e.to || w.email, ...widerrufEingang({ widerruf: w, settings, baseUrl }) };
    return { to: adminEmpfaenger(), replyTo: antwortAn(w.email), ...adminWiderruf({ widerruf: w, settings, baseUrl }) };
  }
  const orderId = mailOrderId(e);
  let order;
  try { order = await readOrder(orderId); } catch { throw new Error(`Bestellung ${orderId} nicht gefunden`); }
  // Dieselben Anhänge wie beim ersten Versand (Beleg-PDFs, bei der Bestätigung die damals gespeicherten Rechtstext-PDFs)
  if (kind === 'admin-neu') {
    const attachments = await mailAnhaenge(order, kind);
    return { to: adminEmpfaenger(), replyTo: antwortAn(order.customer?.email), ...adminNewOrder({ order, settings, baseUrl, anhaenge: attachments.map((a) => a.filename) }), attachments };
  }
  // „Erneut“ einer zugestellten Zahlungserinnerung: dieselbe Tagesgrenze wie der Knopf im Drawer
  const um = kind === 'zahlungserinnerung' ? erinnertHeute(order) : '';
  const laeuft = kind === 'zahlungserinnerung' ? erinnerungLaeuft.get(orderId) : undefined;
  if (um || (laeuft !== undefined && laeuft !== e.id)) throw new Error(`Heute ist schon eine Zahlungserinnerung rausgegangen${um ? ` (um ${um} Uhr)` : ''} – eine je Tag`);
  const body = kind.startsWith('status:') ? { kind: 'status', status: kind.slice(7) }
    : kind.startsWith('reklamation:') ? { kind: 'reklamation', phase: kind.slice(12) } : { kind };
  const attachments = await mailAnhaenge(order, kind);
  const m = renderOrderMail(order, { ...body, anhaenge: attachments.map((a) => a.filename) });
  return { to: e.to || customerAddress(order), subject: m.subject, text: m.text, html: m.html, attachments };
}

// ---------------------------------------------------------------------------
// PDF-Belege und PDF-Rechtstexte (lib/html-pdf.js: eigener Satz mit eingebetteten Schriften Inter/Fraunces, ohne Fremdpakete)
// Lieber keine PDF als eine falsche: der Satz arbeitet streng (Zeichen ohne Glyphe, nicht unterstützter Aufbau, Selbstprüfung
// → PdfError) — dann bleibt es beim Link auf den HTML-Beleg bzw. beim Rechtstext als HTML-Anhang. Eine PDF-Panne hält nie
// eine Bestellung, eine Antwort oder eine Mail auf; protokolliert werden nur Code, Codepunkt und Bestellnummer (keine
// Kundendaten). orders/<ID>/<art>.pdf entsteht einmal aus der gespeicherten HTML-Datei und wird danach nie verändert.
// ---------------------------------------------------------------------------
const BELEG_ARTEN = { rechnung: 'Rechnung', gutschrift: 'Gutschrift', storno: 'Stornorechnung' };
const PDF_TYP = 'application/pdf';
let pdfMod = null;
let pdfWarned = false;
/** lib/html-pdf.js dynamisch laden (wie lib/legal.js): fehlt das Modul oder ist es fehlerhaft, gibt es einfach keine PDFs */
async function pdfModul() {
  if (pdfMod) return pdfMod;
  try {
    const m = await import('./lib/html-pdf.js');
    if (typeof m.belegPdf !== 'function' || typeof m.legalPdf !== 'function') throw new Error('belegPdf/legalPdf fehlen');
    pdfMod = m;
    pdfWarned = false;
  } catch (err) {
    if (!pdfWarned) { pdfWarned = true; console.warn(`⚠️  PDF-Satz nicht verfügbar (lib/html-pdf.js): ${err?.code || err?.name || 'Fehler'} – Belege nur als Link, Rechtstexte als HTML`); }
    return null;
  }
  return pdfMod;
}
/** Protokoll einer gescheiterten PDF — nur Code, Codepunkt, Art und Bestellnummer (Meldung/e.context können Kundentext enthalten) */
function pdfFehler(was, orderId, err) {
  const cp = Number.isInteger(err?.codePoint) ? ` U+${err.codePoint.toString(16).toUpperCase().padStart(4, '0')}` : '';
  console.warn(`📄 PDF ${was}${orderId ? ` ${orderId}` : ''} nicht erzeugt: ${err?.code || err?.name || 'Fehler'}${cp} – stattdessen Link bzw. HTML`);
}
/** Beleg-Datum als Erstellungsdatum der PDF (deterministisch: dieselbe Datei ergibt dieselben Bytes) — nur ISO-Zeit mit Z */
function belegDatum(order, art) {
  const r = order?.reklamation || {};
  const v = art === 'rechnung' ? order?.invoiceAt || order?.completedAt || order?.createdAt
    : art === 'gutschrift' ? r.resolvedAt || r.updatedAt : order?.storno?.at;
  return typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?Z$/.test(v) ? v : undefined;
}
/** Dateiname: formsam-Rechnung-RE-2026-0042.pdf | formsam-Gutschrift-… | formsam-Stornorechnung-… (Nummer nur [A-Za-z0-9._-]) */
function belegPdfName(order, art) {
  const nr = art === 'rechnung' ? order?.invoiceNo : art === 'gutschrift' ? order?.reklamation?.gutschriftNo : order?.storno?.nr;
  const s = String(nr || order?.orderId || '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 40);
  return `formsam-${BELEG_ARTEN[art]}${s ? `-${s}` : ''}.pdf`;
}
/** Datei einmal anlegen, nie ersetzen (Temp-Datei 0600 + link): gibt es sie schon, bleibt sie → Inhalt der vorhandenen Datei */
async function einmalSchreiben(file, buffer) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    await writeFile(tmp, buffer, { mode: 0o600, flag: 'wx' });
    try { await link(tmp, file); } catch (err) {
      if (err?.code === 'EEXIST') return await readFile(file);
      if (existsSync(file)) return await readFile(file);
      await rename(tmp, file);   // Dateisystem ohne harte Links: die laufende Erzeugung ist je Datei ohnehin nur einmal unterwegs
    }
    return buffer;
  } finally { await rm(tmp, { force: true }).catch(() => {}); }
}
const pdfLaeuft = new Map();       // '<ID>/<art>' → laufende Erzeugung (gleichzeitige Aufrufe teilen sie)
const pdfGescheitert = new Map();  // '<ID>/<art>' → Stand der HTML-Datei, an dem der Satz scheiterte (nicht bei jedem Abruf neu rechnen)
/**
 * PDF zu einem Beleg (art: rechnung | gutschrift | storno) → { buffer, filename } oder null. Liegt orders/<ID>/<art>.pdf schon
 * vor, wird sie genommen; sonst entsteht sie EINMAL aus der gespeicherten <art>.html (Datum = Belegdatum) und bleibt danach,
 * wie sie ist. Ohne HTML-Beleg oder wenn der Satz scheitert: null (dann gilt der Link auf die HTML-Fassung).
 */
function ensureBelegPdf(order, art) {
  const id = String(order?.orderId || '');
  if (!Object.hasOwn(BELEG_ARTEN, art) || !ORDER_ID_RE.test(id)) return Promise.resolve(null);
  const key = `${id}/${art}`;
  if (pdfLaeuft.has(key)) return pdfLaeuft.get(key);
  const p = (async () => {
    const filename = belegPdfName(order, art);
    const file = path.join(ORDERS, id, `${art}.pdf`);
    try { return { buffer: await readFile(file), filename }; } catch (err) { if (err?.code !== 'ENOENT') { pdfFehler(art, id, err); return null; } }
    const htmlFile = path.join(ORDERS, id, `${art}.html`);
    let html, stand;
    try { const st = await stat(htmlFile); stand = `${st.size}:${st.mtimeMs}`; html = await readFile(htmlFile, 'utf8'); } catch { return null; }
    if (pdfGescheitert.get(key) === stand) return null;
    const mod = await pdfModul();
    if (!mod) return null;
    let buffer;
    try { ({ buffer } = mod.belegPdf(html, { createdAt: belegDatum(order, art) })); } catch (err) {
      if (pdfGescheitert.size >= 2000) pdfGescheitert.delete(pdfGescheitert.keys().next().value);
      pdfGescheitert.set(key, stand);
      pdfFehler(art, id, err);
      return null;
    }
    // nicht speicherbar (z. B. Platte voll): die PDF taugt trotzdem als Anhang, beim nächsten Abruf wird sie neu gesetzt
    try { buffer = await einmalSchreiben(file, buffer); } catch (err) { pdfFehler(`${art} (Speichern)`, id, err); }
    return { buffer, filename };
  })().catch((err) => { pdfFehler(art, id, err); return null; }).finally(() => pdfLaeuft.delete(key));
  pdfLaeuft.set(key, p);
  return p;
}
const RECHTSTEXTE = [['agb', 'formsam-AGB'], ['widerruf', 'formsam-Widerrufsbelehrung']];
const rechtPdfCache = new Map();   // SHA-256 der Druckfassung → PDF bzw. null (gleiche Fassung → dieselben Bytes, ohne neu zu setzen)
/** Rechtstext als PDF in der heute gültigen Fassung → Buffer oder null (z. B. INCOMPLETE: Firmendaten unvollständig) */
async function rechtPdf(slug, orderId) {
  const [lmod, pmod] = [await legalModule(), await pdfModul()];
  if (!lmod || !pmod || typeof lmod.renderLegalPage !== 'function') return null;
  const opts = { settings, baseUrl: baseUrlFor(settings), logoHtml: logoHTML(28) };
  try {
    // Schlüssel: Druckfassung + Firmendaten (die Pflichtangaben-Prüfung von legalPdf hängt an ihnen, auch wo der Text sie nicht nennt)
    const key = sha256(`${slug}\n${JSON.stringify(settings.company || {})}\n${lmod.renderLegalPage(slug, { ...opts, forPdf: true })}`);
    if (!rechtPdfCache.has(key)) {
      let buf = null;
      try { buf = pmod.legalPdf(slug, { ...opts, createdAt: lmod.LEGAL_STAND || undefined }).buffer; } catch (err) { pdfFehler(slug, orderId, err); }
      if (rechtPdfCache.size >= 16) rechtPdfCache.delete(rechtPdfCache.keys().next().value);
      rechtPdfCache.set(key, buf);
    }
    return rechtPdfCache.get(key);
  } catch (err) { pdfFehler(slug, orderId, err); return null; }
}
/**
 * AGB und Widerrufsbelehrung (mit Muster-Widerrufsformular) für die Bestellbestätigung — so hat die Kundschaft die
 * Vertragsbedingungen auf einem dauerhaften Datenträger (§ 312f Abs. 2 BGB). Je Text: die beim Abschluss verschickte PDF
 * (orders/<ID>/agb.pdf, widerruf.pdf — damit „Erneut“ den damaligen Stand schickt), sonst jetzt als PDF (speichern: beim
 * Abschluss festhalten), sonst wie bisher als HTML. Ohne lib/legal.js: keine Anhänge.
 */
async function rechtsAnhaenge(order, { speichern = false } = {}) {
  const out = [];
  const id = ORDER_ID_RE.test(String(order?.orderId || '')) ? order.orderId : '';
  for (const [slug, name] of RECHTSTEXTE) {
    try {
      const file = id ? path.join(ORDERS, id, `${slug}.pdf`) : '';
      let buf = null;
      if (file) { try { buf = await readFile(file); } catch { /* noch keine gespeicherte Fassung */ } }
      if (!buf) {
        buf = await rechtPdf(slug, id);
        if (buf && speichern && file) { try { buf = await einmalSchreiben(file, buf); } catch (err) { pdfFehler(`${slug} (Speichern)`, id, err); } }
      }
      if (buf) { out.push({ filename: `${name}.pdf`, content: buf, contentType: PDF_TYP }); continue; }
      const mod = await legalModule();
      const html = mod ? await mod.renderLegalPage(slug, { settings, baseUrl: baseUrlFor(settings), forMail: true }) : null;
      if (typeof html === 'string') out.push({ filename: `${name}.html`, content: html, contentType: 'text/html; charset=utf-8' });
    } catch (err) { console.error(`Anhang ${name} fehlgeschlagen:`, err?.code || err?.message || err); }
  }
  return out;
}
/**
 * Anhänge einer Bestellmail — dieselben beim ersten Versand, bei „Erneut“ und beim Senden aus dem Drawer. kind wie im
 * Versandprotokoll: bestaetigung = Rechnung (PDF) + AGB + Widerrufsbelehrung, admin-neu = Rechnung, status:storniert =
 * Stornorechnung, reklamation:erledigt mit Gutschrift = Gutschrift. Fehlt eine Beleg-PDF, bleibt es beim Link in der Mail.
 */
async function mailAnhaenge(order, kind, { speichern = false } = {}) {
  const out = [];
  const beleg = async (art) => {
    const b = await ensureBelegPdf(order, art);
    if (b) out.push({ filename: b.filename, content: b.buffer, contentType: PDF_TYP });
  };
  try {
    if (kind === 'bestaetigung' || kind === 'admin-neu') await beleg('rechnung');
    if (kind === 'bestaetigung') out.push(...await rechtsAnhaenge(order, { speichern }));
    if (kind === 'status:storniert' && order?.storno?.nr) await beleg('storno');
    if (kind === 'reklamation:erledigt' && order?.reklamation?.gutschriftNo) await beleg('gutschrift');
  } catch (err) { pdfFehler(kind, order?.orderId, err); }
  return out;
}
/**
 * Mail zu einer Bestellung rendern (Admin: Vorschau & Versand). kind: bestaetigung | status | freitext | reklamation (+ phase) | zahlungserinnerung
 * anhaenge: Dateinamen der Anhänge (mailAnhaenge: Beleg-PDFs, Rechtstexte) — die Mail nennt nur, was wirklich anhängt
 */
function renderOrderMail(order, { kind, status, phase, subject, text, anhaenge = [] } = {}) {
  const baseUrl = baseUrlFor(settings);
  switch (kind) {
    case 'reklamation': {
      const ph = String(phase || '');
      if (!REKLA_PHASES.includes(ph)) throw httpError(400, 'Unbekannte Reklamationsphase (angelegt | eingegangen | erledigt | abgelehnt)');
      const r = order.reklamation;
      if (!r) throw httpError(400, 'Zu dieser Bestellung gibt es keine Reklamation');
      // Nur die Phase zum aktuellen Stand — sonst ginge z. B. eine Ablehnungs-Mail zu einer bereits erledigten Erstattung raus
      if (REKLA_PHASE_OF[r.status] !== ph) {
        throw httpError(400, `Phase „${ph}“ passt nicht zum Status der Reklamation (${REKLA_STATUS[r.status] || r.status} → Mail „${REKLA_PHASE_OF[r.status] || '–'}“)`);
      }
      return { key: `reklamation:${ph}`, kind: `reklamation:${ph}`, ...reklamationMail({ order, phase: ph, settings, baseUrl, anhaenge }) };
    }
    case 'bestaetigung':
      return { key: 'bestaetigung', kind, ...orderConfirmation({ order, settings, baseUrl, anhaenge }) };
    case 'status': {
      const st = String(status || order.status || '');
      if (!STATUSES.includes(st)) throw httpError(400, 'Ungültiger Status');
      if (!statusMailAllowed(st)) throw httpError(400, `Für den Status „${STATUS_LABELS[st] || st}“ gibt es keine Mail-Vorlage`);
      return { key: st, kind: `status:${st}`, ...orderStatus({ order, status: st, settings, baseUrl, storno: st === 'storniert' ? stornoMailInfo(order) : null, anhaenge }) };
    }
    case 'zahlungserinnerung': {
      // Nur für offene Vorkasse mit Betrag — nach Zahlung oder Storno gibt es nichts zu erinnern
      if (order.payment === 'paypal' || order.paymentStatus === 'bezahlt' || order.status === 'storniert' || !(euro(order.total) > 0)) {
        throw httpError(400, 'Eine Zahlungserinnerung gibt es nur für offene Vorkasse-Bestellungen (nicht bezahlt, nicht storniert, Betrag über 0 €)');
      }
      // Nie abgeschlossene Kasse (keine Rechnung, keine Bestätigung — wie „Kasse abgebrochen“ im Admin): kein Vertrag, keine Zahlungspflicht
      if (kasseNieAbgeschlossen(order)) {
        throw httpError(400, 'Die Kasse dieser Bestellung wurde nie abgeschlossen (keine Rechnung, keine Bestätigung) – dafür gibt es keine Zahlungserinnerung');
      }
      return { key: 'zahlungserinnerung', kind, ...zahlungserinnerung({ order, settings, baseUrl }) };
    }
    case 'freitext': {
      const subj = String(subject || '').trim().slice(0, 200);
      const body = String(text || '').trim().slice(0, 20000);
      if (!subj || !body) throw httpError(400, 'Bitte Betreff und Text ausfüllen');
      return { key: null, kind, ...customMessage({ order, subject: subj, text: body, settings, baseUrl }) };
    }
    default:
      throw httpError(400, 'Unbekannte Mail-Art (bestaetigung | status | freitext | reklamation | zahlungserinnerung)');
  }
}

// Bestellung abgeschlossen → Bestätigung an den Kunden, Kopie an den Shop (adminTo — auch mehrere —, sonst Firmen-Adresse)
hooks.orderCompleted = async (order) => {
  if (order.mailsSent?.bestaetigung) return;   // /complete wurde doppelt aufgerufen
  const baseUrl = baseUrlFor(settings);
  const mc = mailSettings(settings.mail);
  const cust = customerAddress(order);
  if (isEmail(cust.email)) {
    // Rechnung als PDF + AGB und Widerrufsbelehrung zum Aufbewahren (PDF, je Bestellung gespeichert; sonst HTML) — hier, nach der
    // Antwort an die Kasse; scheitert eine PDF, geht die Mail trotzdem (ohne diese PDF, der Text nennt nur, was anhängt)
    const attachments = await mailAnhaenge(order, 'bestaetigung', { speichern: true });
    const m = orderConfirmation({ order, settings, baseUrl, anhaenge: attachments.map((a) => a.filename) });
    const q = await queueOrderMail(order, 'bestaetigung', { to: cust, subject: m.subject, text: m.text, html: m.html, attachments, kind: 'bestaetigung' });
    if (q === null) return;   // parallel schon bestätigt → auch keine zweite Admin-Kopie
  }
  const admins = adminEmpfaenger();
  if (mc.adminCopy && admins.length) {
    const attachments = await mailAnhaenge(order, 'admin-neu');   // Rechnung als PDF (schon erzeugt, aus orders/<ID>/rechnung.pdf)
    const m = adminNewOrder({ order, settings, baseUrl, anhaenge: attachments.map((a) => a.filename) });
    await mailer.queue({ to: admins, replyTo: antwortAn(cust.email), subject: m.subject, text: m.text, html: m.html, attachments, kind: 'admin-neu', ref: order.orderId });
  }
};
// Statuswechsel → Status-Mail (nur mit notify, aktivierter Automatik und passender Vorlage; je Status einmal)
hooks.statusChanged = async (order, prevStatus, { notify = true } = {}) => {
  const status = order.status;
  if (!notify || !mailSettings(settings.mail).autoStatusMails || !statusMailAllowed(status)) return;
  // Storno einer nie abgeschlossenen, unbezahlten Kasse: Die Kundschaft hat keine Bestätigung bekommen und schuldet nichts — eine
  // Stornomail („Falls du bereits überwiesen hast …“) verwirrte nur. Bezahlt (PayPal) geht sie weiter raus, ebenso mit einer
  // PayPal-Zahlung, die PayPal noch prüft (das Geld kann noch eingehen — „… erstatte ich dir den Betrag zurück“).
  if (status === 'storniert' && !order.completedAt && !order.invoiceNo && order.paymentStatus !== 'bezahlt' && !paypalPrueft(order)) return;
  if (order.mailsSent?.[status]) return;
  const cust = customerAddress(order);
  if (!isEmail(cust.email)) return;
  const attachments = await mailAnhaenge(order, `status:${status}`);   // Storno: Stornorechnung als PDF
  const m = orderStatus({ order, status, settings, baseUrl: baseUrlFor(settings), storno: status === 'storniert' ? stornoMailInfo(order) : null, anhaenge: attachments.map((a) => a.filename) });
  await queueOrderMail(order, status, { to: cust, subject: m.subject, text: m.text, html: m.html, attachments, kind: `status:${status}` });
};
// Reklamation angelegt/eingegangen/erledigt/abgelehnt → Kundenmail (je Phase einmal: mailsSent['reklamation:<phase>'])
hooks.reklamation = async (order, phase, { notify = true } = {}) => {
  if (!notify || !mailSettings(settings.mail).autoStatusMails || !order.reklamation || !REKLA_PHASES.includes(phase)) return;
  const key = `reklamation:${phase}`;
  if (order.mailsSent?.[key]) return;
  const cust = customerAddress(order);
  if (!isEmail(cust.email)) return;
  const attachments = await mailAnhaenge(order, key);   // erledigt mit Gutschrift: Gutschrift als PDF
  const m = reklamationMail({ order, phase, settings, baseUrl: baseUrlFor(settings), anhaenge: attachments.map((a) => a.filename) });
  await queueOrderMail(order, key, { to: cust, subject: m.subject, text: m.text, html: m.html, attachments, kind: key });
};
// Widerruf eingegangen → Eingangsbestätigung an die angegebene Adresse (sofort, mit Inhalt, Datum/Uhrzeit, Referenz) und
// Meldung an den Shop (adminTo, sonst Firmen-Adresse) — die Meldung geht unabhängig von „Kopie an den Shop“ raus,
// ein Widerruf darf nicht untergehen. Zugeordnete Bestellung: Zustellung dort vermerkt (mailsSent['widerruf:<Referenz>'] + Historie).
// w.bestaetigungGebremst (Bremse für Widerruf-Mails an dieselbe Adresse): keine Eingangsbestätigung, die Meldung an den Shop geht trotzdem.
hooks.widerruf = async (w) => {
  const baseUrl = baseUrlFor(settings);
  const m = widerrufEingang({ widerruf: w, settings, baseUrl });
  const msg = { to: { name: w.name, email: w.email }, subject: m.subject, text: m.text, html: m.html, kind: 'widerruf', ref: w.ref };
  if (!w.bestaetigungGebremst) {
    if (w.orderMatched) await queueOrderMail({ orderId: w.orderId }, `widerruf:${w.ref}`, msg);
    else await mailer.queue(msg);
  }
  const admins = adminEmpfaenger();
  if (admins.length) {
    const a = adminWiderruf({ widerruf: w, settings, baseUrl });
    await mailer.queue({ to: admins, replyTo: antwortAn(w.email), subject: a.subject, text: a.text, html: a.html, kind: 'admin-widerruf', ref: w.ref });
  }
};
// Anfrage aus dem Shop („Farbe anfragen“ / „Individuelles Angebot“) → nur Meldung an den Shop (adminTo, sonst Firmen-Adresse) mit
// Reply-To = Kundin; über mailer.queue automatisch mit Auto-Submitted. Keine Mail an die angegebene Adresse (siehe POST /api/anfrage).
hooks.anfrage = async (a) => {
  const admins = adminEmpfaenger();
  if (!admins.length) { console.warn(`✉️  Anfrage ${a.id}: keine Admin-Adresse eingetragen – steht nur in der Anfrageliste im Admin`); return; }
  const m = adminAnfrage({ anfrage: a, settings, baseUrl: baseUrlFor(settings) });
  await mailer.queue({ to: admins, replyTo: antwortAn(a.email), subject: m.subject, text: m.text, html: m.html, kind: 'admin-anfrage', ref: a.id });
};
// Neues Kundenkonto → Willkommensmail
hooks.userRegistered = async (user) => {
  if (!isEmail(user?.email)) return;
  const m = welcome({ user, settings, baseUrl: baseUrlFor(settings), verifyLink: user.verifyLink || '' });
  await mailer.queue({ to: { name: user.name, email: user.email }, subject: m.subject, text: m.text, html: m.html, kind: 'willkommen', ref: user.id });
};

// ---------------------------------------------------------------------------
// Preisberechnung (Server = einzige Wahrheit)
// ---------------------------------------------------------------------------
// Normalgrößen (Standard-Höhe des Produkts, Breite 100 %)
const NORMAL_HEIGHT = { eierbecher: 58, vase: 150 };

/** Größenaufschlag in € — Mehrvolumen relativ zur Normalgröße, nur nach oben. */
function volumeSurcharge(product, config, basePrice) {
  const vol = settings.pricing.volumen || {};
  const h = Number(config?.height) || NORMAL_HEIGHT[product] || 1;
  const w = Number(config?.width) || 1;
  const rel = (h / (NORMAL_HEIGHT[product] || h)) * w * w;
  const extra = Math.max(0, rel - 1); // Mehrvolumen-Anteil (1 = +100 %)
  if (extra <= 0) return 0;
  return Math.round(extra * ((vol.prozent || 0) / 100 * basePrice + (vol.euro || 0)) * 100) / 100;
}

function discountFor(product, qty) {
  const tiers = settings.pricing[product]?.discounts || [];
  let off = 0;
  for (const t of tiers) if (qty >= t.qty && t.off > off) off = t.off;
  return off;
}
/**
 * Gravurtext ohne Steuer- und Formatzeichen (Cc: C0/C1, Cf: Bidi-Marken, Null-Breiten-Zeichen …, dazu U+2028/2029): Die
 * Druckdatei kennt für sie keine Glyphe und lässt sie weg (textrelief.js) — Preis (priceItem, wie pricing.js), Bestellung und
 * Belege (positionSauber) sehen so genau den gedruckten Text; nur unsichtbare Zeichen = keine Gravur, kein Aufpreis.
 * Ausnahme weiches Trennzeichen (U+00AD, formal Cf): Die Gravurschriften (und die Ersatzschrift) haben dafür einen sichtbaren
 * Strich, die Druckdatei graviert ihn — Bestellung, Beleg und Preis tragen ihn deshalb als „-“ (pricing.js gleich).
 */
const gravurSichtbar = (t) => String(t ?? '').replace(/\u00ad/g, '-').replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, '');
/** Gravur-Regel (Spiegel von public/js/pricing.js und geometry.js): Die Geometrie schaltet die Gravur ab,
 * sobald die WIRKSAME Mustertiefe über 2,5 mm (Vase) bzw. 2,0 mm (Eierbecher) liegt — dann darf
 * auch kein Gravur-Aufpreis berechnet werden. Wirksam = Wunschtiefe, begrenzt durch die
 * Musterklemme aus geometry.js (Gehämmert liegt dank seiner eigenen Grenze nie darüber). */
function gravurAllowed(c, product) {
  const depth = +c?.depth || 0;
  const isVase = (product || c?.product) === 'vase';
  const pattern = c?.pattern;
  if (!pattern || pattern === 'glatt') return true;
  const cap = pattern === 'lamellen' ? (isVase ? 6 : 3)
    : pattern === 'gehaemmert' ? (isVase ? 2.5 : 2.0)
    : pattern === 'skelett' ? (isVase ? 1.8 : 1.0)
    : pattern === 'koralle' ? (isVase ? 6 : 1.0)
    : 1.6;
  return Math.min(depth, cap) <= (isVase ? 2.5 : 2.0) + 1e-9;
}
/**
 * Körperfarbe einer Position: per Farb-ID (item.color), sonst über den Anzeigenamen — alte Warenkorb-Items
 * kennen nur colorName, ggf. mit Finish-Zusatz („Gold · metallic“ / „Gold (metallic)“), der abgeschnitten wird.
 */
function colorOfItem(item) {
  const cols = settings.colors || [];
  const id = typeof item?.color === 'string' ? item.color : '';
  if (id) { const c = cols.find((x) => x.id === id); if (c) return c; }
  const raw = String(item?.colorName || '').trim();
  if (!raw) return null;
  const plain = ohneFinish(raw);   // linear (der frühere Ausdruck blockierte bei langen Namen den ganzen Server)
  return cols.find((x) => x.name === raw) || (plain && cols.find((x) => x.name === plain)) || null;
}
/**
 * Stückpreis: uvp = Grundpreis + Untersetzer + Gravur + Farbschrift + Muster-Aufpreis + Farbaufpreis + Größe;
 * unit = uvp abzüglich Aktionsprozent (wenn eine Aktion für Produkt + Oberfläche gilt); dieselbe Formel rechnet der Client
 * in pricing.js (unitParts/unitPrice, Zeile: linePrice). parts = Aufschlüsselung in € (0 = nicht zutreffend).
 * Während einer Aktion ohne „mengenrabatt“ entfällt der Mengenrabatt (off = 0) — aber mit einer Aktion zahlt niemand mehr als
 * ohne: ist der Normalpreis der Zeile mit Mengenrabatt nicht teurer als der Aktionspreis (z. B. 3 Vasen bei −10 % ohne
 * Mengenrabatt), gilt für diese Zeile der Normalpreis mit Mengenrabatt und keine Aktion (aktionProzent 0, aktionName null).
 * aktionen = Ergebnis von aktiveAktionen() (computeTotals wertet sie einmal je Anfrage aus, damit alle Zeilen denselben Stand sehen);
 * für die Zeile gilt die erste passende (aktionFuer) — aktionName/aktionId nennen sie, null ohne Aktion.
 */
function priceItem(item, aktionen = aktiveAktionen()) {
  const p = settings.pricing[item.product];
  if (!p) throw new Error('Unbekanntes Produkt');
  const qty = Math.max(1, Math.min(50, parseInt(item.qty, 10) || 1));
  const c = item.config || {};
  const hasText = !!gravurSichtbar(c.text).trim() && gravurAllowed(c, item.product);
  const col = colorOfItem(item);
  // Lampenschirm: Preis aus Form, Größe und Oberfläche (lampen-produkt.js), dazu nur der Farbaufpreis — kein Mengenrabatt, keine Aktion
  const lampe = item.product === 'lampe' ? lampenPreis(c, p) : null;
  if (item.product === 'lampe' && lampe === null) throw new Error('Unbekannter Lampenschirm');
  const parts = lampe !== null ? { grund: lampe, untersetzer: 0, gravur: 0, farbschrift: 0, muster: 0, farbe: euro(col?.aufpreis), groesse: 0 } : {
    grund: euro(p.single),
    untersetzer: item.product === 'eierbecher' && item.saucer ? euro(p.untersetzer) : 0,
    gravur: hasText ? euro(settings.pricing.gravur) : 0,
    farbschrift: hasText && c.textStyle === 'farbe' ? euro(settings.pricing.farbschrift) : 0,
    muster: euro(settings.pricing.muster?.[c.pattern]),
    farbe: euro(col?.aufpreis),
    groesse: volumeSurcharge(item.product, c, p.single),
  };
  const uvp = Math.round(Object.values(parts).reduce((s, v) => s + v, 0) * 100) / 100;
  // Erste laufende Aktion, die für Produkt und Oberfläche dieser Zeile gilt (null = voller Preis) — nur, wenn sie die Zeile
  // gegenüber dem Normalpreis mit Mengenrabatt wirklich günstiger macht (gleiche Rechnung wie linePrice() in pricing.js)
  const staffel = discountFor(item.product, qty);
  let aktion = aktionFuer(item, aktionen);
  if (aktion) {
    const unitA = Math.round(uvp * (1 - aktion.prozent / 100) * 100) / 100;
    const lineA = Math.round(unitA * qty * (1 - (aktion.mengenrabatt ? staffel : 0) / 100) * 100) / 100;
    const lineN = Math.round(uvp * qty * (1 - staffel / 100) * 100) / 100;
    if (!(lineA < lineN - 0.004)) aktion = null;
  }
  const aktionProzent = aktion ? aktion.prozent : 0;
  const unit = Math.round(uvp * (1 - aktionProzent / 100) * 100) / 100;
  const aktionBetrag = Math.round((uvp - unit) * 100) / 100;
  const off = aktionProzent > 0 && !aktion.mengenrabatt ? 0 : staffel;
  const lineFull = unit * qty;
  const line = Math.round(lineFull * (1 - off / 100) * 100) / 100;
  // color = aufgelöste Farb-ID (Fallback über den Namen), sonst die vom Client gesendete ID
  const color = col?.id || (typeof item.color === 'string' ? item.color.slice(0, 40) : null);
  return { qty, unit, off, lineFull: Math.round(lineFull * 100) / 100, line, parts, color, uvp, aktionProzent, aktionBetrag, aktionName: aktion ? aktion.name : null, aktionId: aktion ? aktion.id : null };
}
/** Prozent-Rabatt in ganzen Cent, kaufmännisch gerundet (Betrag und Satz je auf zwei Nachkommastellen) → Euro — eine Rechnung mit den Set-Rabatten (pricing.js) */
const prozentAbzug = preisRegel.prozentAbzug;
/**
 * Sets mit Preisregel (Admin → Startseite → Sets: Set-Rabatt in % oder fester Setpreis): aktiv und ALLE Entwürfe freigegeben (galerieSichtbar)
 * — sonst gilt kein Set-Rabatt (der Shop zeigt dann auch keinen Setpreis, lib/startseite.js setsOeffentlich). Startbestand: keine Regel.
 */
const setsFuerPreise = () => startseiteLib.setsMitPreis(settings.startseite?.sets ?? null, (id) => galerieSichtbar(galerie.find((e) => e.id === id)));
/**
 * Summen einer Bestellung: Zeilen (priceItem), Zwischensumme, Set-Rabatte, Gutschein, Versand, Gesamt.
 * aktionen = [{ id, name, prozent, ersparnis, produkte, muster }] für jede Aktion, die mindestens eine Zeile günstiger gemacht hat
 * (Ersparnis = Σ je Zeile Normalpreis mit Staffel − Zeilenpreis, nur Aktionen mit Ersparnis > 0), sortiert nach Ersparnis
 * absteigend; aktion = aktionen[0] || null.
 * Gutschein während einer Aktion: nur mit coupon.mitAktion — gesperrt wird er nur, wenn eine Aktion in DIESER Bestellung etwas
 * spart (sonst coupon null und couponError mit lesbarer Meldung, genannt wird die Aktion mit der größten Ersparnis);
 * Mindestbestellwert nicht erreicht → coupon null mit couponError; unbekannter/inaktiver Code → coupon null ohne couponError
 * (allgemeine Meldung im Client).
 * Set-Rabatte (Admin → Startseite → Sets mit Preisregel, setsFuerPreise): je vollständigem Set im Warenkorb — nur Zeilen, die unverändert
 * einem freigegebenen Entwurf entsprechen (galerieZeile), auch wenn die Vasen einzeln hineingelegt wurden; Abzug je Stück vom Stückpreis
 * nach Aktion und Mengenrabatt (pricing.js setRabatte — dieselbe Rechnung wie Warenkorb und Abschnitt „Sets“). sets = [{ id, name, anzahl,
 * off }], setRabatt = Σ, lines[].setOff = Anteil der Zeile (Grundlage für Provision und Erstattung). Kein Gutschein: gilt immer zusätzlich.
 * Reihenfolge: Zwischensumme (subtotal) → Set-Rabatte → Warenwert (subtotal − setRabatt) → Gutschein (Prozent und Höchstbetrag am
 * Warenwert; der Mindestbestellwert wie die Versandfreigrenze an der Zwischensumme vor dem Set-Rabatt) → Versand → Gesamt. setListe (nur
 * Admin-Vorschau) ersetzt die Sets aus den Einstellungen.
 * Versand (AGB § 6): frei, wenn der Warenwert nach Aktion und Mengenrabatt (subtotal) die Freigrenze erreicht — gemessen VOR
 * Set-Rabatt, Gutschein und Guthaben, damit ein Set oder Gutschein eine Bestellung nie teurer macht. Ein Rabatt-Gutschein mindert nur den
 * Warenwert (off ≤ Warenwert); ein Guthaben ist ein Zahlungsmittel und deckt auch den Versand (off ≤ Warenwert + shipping).
 * total = subtotal − setRabatt + shipping − coupon.off (≥ 0; 0 = nichts zu zahlen). Spiegel im Client: cart.js totals()/checkoutTotals().
 * email = Kundin der Kasse (Höchstzahl eines Gutscheins: ihre eigenen Reservierungen zählen nicht, siehe couponEinloesungen).
 * Empfehlungsprogramm: Ist der Code kein Gutschein (auch kein inaktiver), wird er bei laufendem Programm als Partner-Code gesucht
 * (partnerFuerKasse — Code einer Person mit gültigem persönlichem Link):
 *   Rabatt > 0 → wie ein %-Gutschein über denselben Zweig (gleiche Rundung, kein Mindestwert, Versandfreigrenze vor dem Gutschein),
 *     coupon.empfehlung = true, dazu empfehlung = { code, userId, alias, rabatt, mitAktion } (Zuordnung); spart eine Aktion in DIESER
 *     Bestellung etwas und der Rabatt ist nicht mit Aktionen kombinierbar → couponError, die Zuordnung bleibt (empfehlung)
 *   Rabatt 0 → kein Gutschein, kein Fehler, nur empfehlung (das Gutscheinfeld bleibt frei für einen normalen Gutschein)
 *   eigener Code (accountId = Konto der Kasse, selbstMail = E-Mail-Adresse der Kasse) → couponError, keine Zuordnung; selbstEigen =
 *     'konto' | 'mail' (die Bremse zählt Treffer über die E-Mail-Adresse)
 *   unbekannt → codeUnbekannt (der Aufrufer zählt die Bremse).
 * Bremse gegen Code-Raten (EMPF_FEHL_*, unabhängig vom Empfehlungsprogramm): codeUnbekannt = weder ein aktiver Gutschein noch ein
 * Partner-Code (auch ein inaktiver Gutschein zählt — sonst schiene seine Existenz durch; Programm aus → jeder Partner-Code ist unbekannt).
 * codePruefung false (Anschluss gebremst) → gar kein Code wird mehr ausgewertet, auch kein gültiger Gutschein: couponError — die Antwort
 * ist für jeden Code gleich und verrät nichts mehr.
 */
function computeTotals(items, couponCode, { email = null, accountId = null, selbstMail = null, codePruefung = true, setListe = null } = {}) {
  const aks = aktiveAktionen();
  const lines = items.map((it) => ({ ...it, ...priceItem(it, aks) }));
  const subtotal = Math.round(lines.reduce((s, l) => s + l.line, 0) * 100) / 100;
  // Set-Rabatte: Galerie-ID einer Zeile nur, wenn sie unverändert dem freigegebenen Entwurf entspricht (galerieZeile); setOff immer neu
  // gesetzt (ein mitgeschicktes Feld der Position zählt nie)
  const sr = preisRegel.setRabatte(setListe || setsFuerPreise(), lines.map((l) => ({ gid: galerieZeile(l)?.id || null, qty: l.qty, line: l.line })));
  lines.forEach((l, i) => { l.setOff = sr.anteile[i] > 0 ? sr.anteile[i] : 0; });
  const setRabatt = sr.summe, warenwert = Math.round((subtotal - setRabatt) * 100) / 100;
  // Aktions-ID → Σ Ersparnis der Zeilen: Normalpreis der Zeile MIT dem Mengenrabatt, der ohne die Aktion gälte, minus Zeilenpreis
  // (≥ 0) — ohne „Mengenrabatt zusätzlich“ spart eine Aktion bei 2+ Stück weniger als aktionBetrag·qty, evtl. gar nichts.
  // Gleiche Rechnung wie linePrice().ersparnis in public/js/pricing.js (Warenkorb).
  const ersparnisJe = new Map();
  for (const l of lines) {
    if (!(l.aktionProzent > 0) || !l.aktionId) continue;
    const normal = Math.round((l.uvp * l.qty) * (1 - discountFor(l.product, l.qty) / 100) * 100) / 100;
    ersparnisJe.set(l.aktionId, (ersparnisJe.get(l.aktionId) || 0) + Math.max(0, Math.round((normal - l.line) * 100) / 100));
  }
  const aktionen = aks.filter((a) => ersparnisJe.has(a.id))
    .map((a) => ({ id: a.id, name: a.name, prozent: a.prozent, ersparnis: Math.round(ersparnisJe.get(a.id) * 100) / 100, produkte: a.produkte, muster: a.muster || [] }))
    .filter((a) => a.ersparnis > 0)
    .sort((x, y) => y.ersparnis - x.ersparnis);
  const aktion = aktionen[0] || null;
  // Versand am Warenwert vor Gutschein/Guthaben; Freigrenze ≤ 0 = immer versandkostenfrei (wie AGB § 6 und pricing.js versandText)
  const ship = settings.pricing.shipping || {};
  const shipping = items.length === 0 ? 0 : (subtotal >= euro(ship.freeFrom) ? 0 : euro(ship.flat));
  // Gutschein
  let coupon = null;
  let couponError = null;
  let empfehlung = null, codeUnbekannt = false, selbstEigen = null;
  // Anschluss gebremst (zu viele ungültige Codes): keinen Code mehr nachsehen — gleiche Meldung für gültige und ungültige
  if (couponCode && !codePruefung) couponError = 'Zu viele ungültige Codes von deinem Anschluss – bitte versuch es in einer Stunde noch einmal.';
  else if (couponCode) {
    let c = settings.coupons.find((x) => x.active && String(x.code || '').trim().toLowerCase() === String(couponCode).trim().toLowerCase());
    // Partner-Code (Empfehlungsprogramm) — nur, wenn es keinen Gutschein mit diesem Code gibt (auch keinen inaktiven)
    if (!c && empfehlungAktiv() && typeof couponCode === 'string' && !couponByCode(couponCode)) {
      const pk = partnerFuerKasse(couponCode, { accountId, email: selbstMail });
      if (pk?.eigener) {
        selbstEigen = pk.perMail ? 'mail' : 'konto';
        couponError = pk.perMail ? 'Dieser Code gilt nicht für Bestellungen der Person, der er gehört.' : `„${pk.code}“ ist dein eigener Empfehlungscode – für deine eigenen Bestellungen gilt er nicht.`;
      } else if (pk) {
        empfehlung = { code: pk.code, userId: pk.userId, alias: pk.alias, rabatt: pk.rabatt, mitAktion: pk.mitAktion };
        if (pk.rabatt > 0) {
          if (aktion && !pk.mitAktion) couponError = `Der Rabatt von „${pk.code}“ gilt nicht zusammen mit der Aktion „${aktion.name}“.`;
          // wie ein %-Gutschein (derselbe Zweig unten — gleiche Rundung wie ein normaler 10-%-Gutschein)
          else c = { code: pk.code, type: 'percent', value: pk.rabatt, minOrder: 0, active: true, mitAktion: true, empfehlung: true };
        }
      }
    }
    // Weder aktiver Gutschein noch Partner-Code (auch: inaktiver Gutschein, Programm aus) → zählt in der Bremse gegen Code-Raten
    if (!c && !empfehlung && !selbstEigen) codeUnbekannt = true;
    // Mindestbestellwert nicht (mehr) erreicht — z. B. Menge im Warenkorb verringert: mit Meldung statt still ohne Gutschein
    // abrechnen (die Kasse zeigt sie, der Checkout lehnt mit 400 ab). Guthaben gilt ohne Mindestbestellwert (AGB § 14).
    // Optionale Grenzen normaler Codes: gueltigBis (Datum, deutsche Zeit, einschließlich) und maxEinloesungen (Bestellungen, die
    // den Code fest eingelöst oder gerade in der Kasse einer anderen Kundin reserviert haben — couponEinloesungen; email = Kasse)
    if (c && !isGuthaben(c) && c.gueltigBis && heuteBerlin() > c.gueltigBis) couponError = `Gutschein „${c.code}“ ist abgelaufen (gültig bis ${dateDE(`${c.gueltigBis}T12:00:00Z`)}).`;
    else if (c && !isGuthaben(c) && c.maxEinloesungen > 0 && couponEinloesungen(c, { email }) >= c.maxEinloesungen) couponError = eigeneUnklareZahlung(c, email) || gutscheinVergeben(c);
    // Mindestbestellwert wie die Versandfreigrenze an der Zwischensumme VOR dem Set-Rabatt (AGB § 14): ein Set verdrängt nie einen Gutschein
    else if (c && !isGuthaben(c) && subtotal < (c.minOrder || 0)) couponError = `Gutschein „${c.code}“ gilt erst ab einem Bestellwert von ${money(c.minOrder)}.`;
    else if (c) {
      // Guthaben-Gutschein (Gutschrift): höchstens der noch offene Restwert
      const rest = isGuthaben(c) ? couponRest(c, { email }) : null;
      if (rest !== null && rest <= 0) {
        couponError = eigeneUnklareZahlung(c, email) || `Gutschein „${c.code}“ ist bereits vollständig eingelöst.`;
      } else if (aktion && !c.mitAktion) {
        couponError = `Gutschein „${c.code}“ ist nicht mit der Aktion „${aktion.name}“ kombinierbar.`;
      } else {
        const wert = euro(c.value);
        // Guthaben: bis zum Rest, höchstens Warenwert + Versand (Zahlungsmittel); Rabatt: höchstens der Warenwert, Prozent ≤ 100 — Warenwert
        // = nach Set-Rabatt. Prozent kaufmännisch auf den Cent (in ganzen Cent gerechnet: 20,10 € × 5 % = 1,005 → 1,01 €, nicht 1,00 € durch den Gleitkomma-Rest)
        const off = rest !== null ? Math.min(rest, wert, Math.round((warenwert + shipping) * 100) / 100)
          : c.type === 'fixed' ? Math.min(wert, warenwert) : prozentAbzug(warenwert, Math.min(100, wert));
        // guthaben: Anrechnung eines Guthabens (Gutschrift) — die Rechnung weist das Entgelt dann ohne diesen Abzug aus (USt!)
        coupon = { code: c.code, type: c.type, value: c.value, off: Math.round(off * 100) / 100, ...(isGuthaben(c) ? { guthaben: true } : {}), ...(c.empfehlung ? { empfehlung: true } : {}) };
      }
    }
  }
  const total = Math.max(0, Math.round((warenwert + shipping - (coupon?.off || 0)) * 100) / 100);
  return { lines, subtotal, sets: sr.sets, setRabatt, coupon, couponError, shipping, total, aktion, aktionen, empfehlung, codeUnbekannt, selbstEigen };
}
/**
 * Farben im Shop, wie /api/colors sie ausliefert: nur aktive; finish fehlt → 'matt', Aufpreis in € auf den Cent, lieferzeit = eigene
 * Lieferzeit der Farbe ('' = allgemeine), aufAnfrage = sichtbar, aber nur anzufragen. Dieselbe Liste bekommt die Preisregel im Server
 * (preisRegelStand) — so rechnet sie mit genau den Farben, die der Browser kennt.
 */
function oeffentlicheFarben() {
  return (settings.colors || []).filter((c) => c.active).map(({ id, name, hex, finish, aufpreis, lieferzeit, aufAnfrage }) => ({ id, name, hex, finish: finish || 'matt', aufpreis: euro(aufpreis), lieferzeit: lieferzeit || '', aufAnfrage: aufAnfrage === true }));
}
/**
 * Gemeinsamer Preisstand: setzt die Preisregel (public/js/pricing.js) auf den Stand, den der Shop über /api/pricing und /api/colors
 * ausliefert — Preise, Produkte, laufende Aktionen, Serverzeit und die Preis-Historie ihrer 30-Tage-Fenster (nur, was die Preisregel
 * liest) und die Farben (oeffentlicheFarben). laufende = aktiveAktionen(); wer daneben mit priceItem rechnet, gibt dieselbe Liste mit.
 * → der gesetzte Preisstand (Felder wie /api/pricing, z. B. für preisRegel.versandText(stand)).
 * pricing.js hält den Stand als Modulzustand: Wer danach damit rechnet (linePrice, referenzpreis, abPreis, aktionProzentGueltig …),
 * tut das synchron ohne await dazwischen — sonst kann eine andere Anfrage den Stand inzwischen neu gesetzt haben.
 * Nutzer: aktionsBezug (Bezugspreis an der Bestellung), vaseDaten (Preise für Seiten, die der Server schreibt).
 */
function preisRegelStand(laufende = aktiveAktionen()) {
  const pr = settings.pricing;
  // dieselben Felder wie /api/pricing und /api/colors (nur, was die Preisregel liest)
  preisRegel.setPricing({
    currency: pr.currency,
    products: {
      eierbecher: { single: pr.eierbecher.single, untersetzer: pr.eierbecher.untersetzer, discounts: pr.eierbecher.discounts },
      vase: { single: pr.vase.single, discounts: pr.vase.discounts },
      lampe: { ...pr.lampe, discounts: [] },
    },
    shipping: pr.shipping, gravur: pr.gravur, muster: pr.muster || {}, farbschrift: pr.farbschrift || 0, volumen: pr.volumen,
    normalHeight: NORMAL_HEIGHT, produkte: { vase: true, eierbecher: produktAktiv('eierbecher'), lampe: produktAktiv('lampe') },
    aktionen: laufende.map(publicAktion), aktion: publicAktion(laufende[0] || null),
    serverNow: new Date().toISOString(), preisHistorie: preisHistorieFuer(laufende),
  });
  preisRegel.setColors(oeffentlicheFarben());
  return preisRegel.getPricing();
}
/**
 * § 11 PAngV auf Rechnung und in Mails wie in der Kasse: Die Kasse nennt je Aktionszeile den niedrigsten Preis der letzten 30 Tage
 * (Streichpreis), die Prozentangabe dazu und je Aktion die Ersparnis gegenüber diesem Bezugspreis — gerechnet von public/js/pricing.js
 * aus /api/pricing (Preis-Historie). Beim Bestellen rechnet der Server mit genau diesem Modul und demselben Stand nach und hält das
 * Ergebnis an der Bestellung fest (maßgeblich für Belege und Mails):
 *   lines[].aktionRef = { preis, prozent, ersparnis } (Zeilen-Bezugspreis, Prozent, Ersparnis) | null (Aktionspreis ohne gültigen
 *   Bezugspreis — dann nur „Aktionspreis“, ohne Prozent und Ersparnis); nur an Zeilen mit Aktion.
 *   aktionen[].ersparnisRef (Σ der Zeilen) und aktionen[].prozentOk (Prozentzahl der Aktion stimmt für ihren ganzen Geltungsbereich).
 * Weicht der Zeilenpreis des Moduls vom Server-Preis ab (darf nicht vorkommen), gilt für die Zeile kein Bezugspreis. Ändert totals.
 */
function aktionsBezug(totals) {
  if (!totals?.lines?.some((l) => l.aktionProzent > 0)) return totals;
  preisRegelStand();
  const je = new Map();   // Aktions-ID → Σ Ersparnis gegenüber dem Bezugspreis
  for (const l of totals.lines) {
    if (!(l.aktionProzent > 0)) continue;
    let ref = null;
    try {
      const lp = preisRegel.linePrice({ product: l.product, qty: l.qty, saucer: l.saucer, config: l.config, color: l.color, colorName: l.colorName });
      if (Math.abs(lp.line - l.line) < 0.005 && String(lp.aktionId ?? '') === String(l.aktionId ?? '')) {
        if (lp.lineRef != null && lp.refProzent >= 1) ref = { preis: lp.lineRef, prozent: lp.refProzent, ersparnis: lp.ersparnisRef };
      } else console.warn(`⚠️  Bezugspreis: Kasse ${lp.line} ≠ Server ${l.line} (${l.product}/${l.config?.pattern}) – Beleg ohne Bezugspreis`);
    } catch (err) { console.warn('⚠️  Bezugspreis nicht berechenbar:', err?.message || err); }
    l.aktionRef = ref;
    if (ref && l.aktionId) je.set(l.aktionId, Math.round(((je.get(l.aktionId) || 0) + ref.ersparnis) * 100) / 100);
  }
  const aktiv = preisRegel.aktionenActive();
  for (const a of totals.aktionen || []) {
    const ak = aktiv.find((x) => String(x.id) === String(a.id));
    a.ersparnisRef = je.get(a.id) || 0;
    a.prozentOk = !!ak && preisRegel.aktionProzentGueltig(ak);
  }
  return totals;
}
/**
 * Preis- und Bestellangaben eines sichtbaren Galerie-Entwurfs (galerieSichtbar) für Seiten, die der Server selbst schreibt: dieselbe
 * Position wie die Karte im Browser (galerie.js posten: 1 Stück in der Farbe des Entwurfs, ohne Untersetzer) und dieselben Regeln
 * wie Kasse (priceItem, /api/quote) und Browser (pricing.js über preisRegelStand). → null (nicht sichtbar) | {
 *   item        Position wie im Warenkorb { product, qty: 1, saucer: false, config, color, colorName }
 *   farbe       Farbe wie /api/colors { id, name, hex, finish, aufpreis, lieferzeit, aufAnfrage } | null (aus dem Shop genommen oder unbekannt)
 *   preis       priceItem: { unit, uvp, parts: { grund, untersetzer, gravur, farbschrift, muster, farbe, groesse }, aktionProzent,
 *               aktionBetrag, aktionName, aktionId, … } — unit = Preis für 1 Stück, während einer Aktion reduziert
 *   ref         Bezugspreis nach § 11 PAngV { tiefst, prozent } wie pricing.js referenzpreis | null (ohne Aktion, ohne gültigen Bezug
 *               oder wenn die Preisregel die Position anders rechnet als der Server — dann kein Streichpreis, wie aktionsBezug)
 *   aktionEnde  Ende der Aktion, die für den Entwurf gilt (ISO) | null
 *   bestellbar  „In den Warenkorb“ geht (dieselben Prüfungen wie /api/quote), sperre = Meldung dazu | null
 *   anfrage     Farbe gibt es nur auf Anfrage („Farbe anfragen“ statt „In den Warenkorb“; bestellbar ist dann false)
 *   lieferzeit  Lieferzeit der Position wie order.lieferzeit („5–8 Werktage“; eigene Lieferzeit der Farbe zählt)
 *   ust         „inkl. MwSt.“ | „Endpreis, keine USt. nach § 19 UStG“ (pricing.js ustText, wie /api/pricing shop.kleinunternehmer)
 *   versandText „zzgl. 4,90 € Versand · ab 39 € versandfrei“ | „Versandkostenfrei“ (pricing.js versandText)
 *   versand     Versand in €, wenn nur dieses eine Stück bestellt wird (Regel von computeTotals) }
 * Setzt den Stand von pricing.js (preisRegelStand) und liest ihn synchron — kein await dazwischen.
 */
function vaseDaten(e) {
  if (!galerieSichtbar(e)) return null;
  const cfg = designs[e.code].config;
  const farbe = oeffentlicheFarben().find((c) => c.id === cfg.color) || null;
  // Farbname wie im Konfigurator („Gold (metallic)“, galerie.js farbName) — gerechnet wird über die Farb-ID
  const colorName = farbe ? (farbe.finish !== 'matt' ? `${farbe.name} (${farbe.finish === 'metall' ? 'metallic' : 'glänzend'})` : farbe.name) : '';
  const item = { product: cfg.product || 'vase', qty: 1, saucer: false, config: { ...cfg }, color: cfg.color || null, colorName };
  const laufende = aktiveAktionen();
  const stand = preisRegelStand(laufende);
  const preis = priceItem(item, laufende);
  const q = preisRegel.unitParts(item);
  const gleich = Math.abs(q.unit - preis.unit) < 0.005 && String(q.aktionId ?? '') === String(preis.aktionId ?? '');
  const sperre = positionenFehler([item]) || produktSperre([item]) || farbSperre([item]);
  const ship = settings.pricing.shipping || {};
  return {
    item, farbe, preis,
    ref: gleich ? preisRegel.referenzpreis(item) : null,
    aktionEnde: (preis.aktionId && laufende.find((a) => a.id === preis.aktionId)?.ende) || null,
    bestellbar: !sperre, sperre: sperre || null,
    anfrage: !!preisRegel.anfrageFarbeVon(item, LIEFER_FARBEN),
    lieferzeit: lieferzeitDerZeilen([item]),
    ust: preisRegel.ustText({ shop: { kleinunternehmer: !!settings.company?.kleinunternehmer } }),
    versandText: preisRegel.versandText(stand),
    versand: preis.unit >= euro(ship.freeFrom) ? 0 : euro(ship.flat),
  };
}
function money(v) {
  return v.toLocaleString('de-DE', { style: 'currency', currency: settings.pricing.currency });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function send(res, code, body, type = 'application/json; charset=utf-8') {
  if (res.headersSent) { if (!res.writableEnded) res.end(); return; }   // Antwort ging schon raus (z. B. Fehler nach Hook)
  res.writeHead(code, { 'Content-Type': type });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}
/**
 * Body lesen (höchstens limit Bytes). Zu groß → sofort Antwort 413 (JSON) und httpError 413 — eine Route, die Lesefehler selbst
 * abfängt, kann die Antwort danach nicht mehr ändern (send() schreibt nichts mehr). Der Rest des Bodys wird noch angenommen und
 * verworfen (bis 64 MB bzw. 10 s) — sonst ginge die Verbindung mit ungelesenen Daten zu und der Absender sähe nur einen
 * Verbindungsabbruch statt der Meldung. Abgebrochene Anfrage → httpError 400.
 */
const ANTWORTEN = new WeakMap();   // Anfrage → Antwort (readBody beantwortet Überlänge selbst, auch in Routen mit eigenem try/catch)
function readBody(req, limit = MAX_JSON) {
  return new Promise((resolve, reject) => {
    let size = 0, zuGross = false;
    const chunks = [];
    const ablehnen = () => {
      zuGross = true; chunks.length = 0;
      const res = ANTWORTEN.get(req);
      if (res && !res.headersSent) send(res, 413, { ok: false, error: 'Anfrage zu groß' });
      reject(httpError(413, 'Anfrage zu groß'));
      const t = setTimeout(() => req.destroy(), 10000);
      req.once('end', () => clearTimeout(t)); req.once('close', () => clearTimeout(t));
    };
    if (Number(req.headers['content-length']) > limit) ablehnen();
    req.on('data', (c) => {
      size += c.length;
      if (zuGross) { if (size > limit + 64 * 1024 * 1024) req.destroy(); return; }
      if (size > limit) { ablehnen(); return; }
      chunks.push(c);
    });
    req.on('end', () => { if (!zuGross) resolve(Buffer.concat(chunks)); });
    req.on('error', () => reject(httpError(400, 'Anfrage abgebrochen')));
  });
}
/**
 * JSON aus einer Anfrage. Eigene Schlüssel „toString“/„valueOf“ fallen weg (auf jeder Ebene): Ein Objekt wie {"toString":1} ließe
 * String(), Number(), Vorlagen-Strings und Vergleiche mit TypeError abbrechen (500 statt 400) — ohne sie wird daraus „[object Object]“
 * bzw. NaN, und die Prüfung der Route meldet einen Eingabefehler. Nützliche Felder heißen nie so.
 */
const jsonAusAnfrage = (buf) => JSON.parse(Buffer.isBuffer(buf) ? buf.toString('utf8') : String(buf), (k, v) => (k === 'toString' || k === 'valueOf' ? undefined : v));
/** JSON-Body als Objekt lesen — kaputtes JSON, leerer Body, null, Liste oder Zahl → httpError 400 „Ungültige Anfrage“ */
async function readJson(req, limit = MAX_JSON) {
  const raw = await readBody(req, limit);
  let v = null;
  try { v = jsonAusAnfrage(raw); } catch { /* unten 400 */ }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw httpError(400, 'Ungültige Anfrage');
  return v;
}
/**
 * Schutz-Kopfzeilen für jede Antwort (vor writeHead gesetzt; Routen mit eigenen Werten überschreiben sie, z. B. Belege mit
 * Referrer-Policy no-referrer). Bewusst ohne script-src: Shop und Admin nutzen Inline-Skripte, Inline-Handler und Worker —
 * eine Skript-Richtlinie bräuchte erst deren Umbau. HSTS setzt nginx (nur über HTTPS sinnvoll, deploy/nginx-formsam.conf).
 */
function schutzKopfzeilen(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'self'; base-uri 'self'; object-src 'none'");
}
/** Datumsstempel YYMMDD (UTC) für Bestell- und Widerrufsnummern */
const stampYYMMDD = (d = new Date()) => d.toISOString().slice(2, 10).replace(/-/g, '');
// Bestellnummern: neu „FS-YYMMDD-XXXXXX“; ältere Bestellungen tragen „OV-…“ und bleiben gültig (Routen/Prüfungen akzeptieren beide)
const ORDER_ID_RE = /^(OV|FS)-\d{6}-[A-F0-9]{4,6}$/;
function newOrderId() {
  return `FS-${stampYYMMDD()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

// ---------------------------------------------------------------------------
// Belegnummern (Rechnung RE-…, Gutschrift GS-…) mit automatischem Jahreswechsel
// ---------------------------------------------------------------------------
/** Kalenderjahr in deutscher Zeit — Belegdatum und Nummernkreis richten sich danach, nicht nach der Server-Zeitzone */
const berlinYear = (d = new Date()) => Number(new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', year: 'numeric' }).format(d));
/**
 * Jahreswechsel im Nummernkreis: steht im Präfix eine Jahreszahl vor dem aktuellen Jahr („RE-2026-“ im Jahr 2027),
 * wird sie auf das aktuelle Jahr gesetzt und der Zähler beginnt wieder bei 1. Präfixe ohne Jahreszahl oder mit
 * aktuellem/künftigem Jahr bleiben unverändert. Reine Funktion (Datum injizierbar) — vergebene Nummern ändern sich nie.
 * → { prefix, next, gewechselt }
 */
function belegJahreswechsel(prefix, next, now = new Date()) {
  const year = berlinYear(now);
  const p = String(prefix ?? '');
  const n = Math.max(1, Math.round(Number(next)) || 1);
  const m = p.match(/(?<!\d)(?:19|20)\d{2}(?!\d)/);
  if (m && Number(m[0]) < year) return { prefix: p.slice(0, m.index) + year + p.slice(m.index + 4), next: 1, gewechselt: true };
  return { prefix: p, next: n, gewechselt: false };
}
/**
 * Nächste Belegnummer aus settings[prefixKey] + settings[nextKey] ziehen (vierstellig, mit Jahreswechsel) und den Zähler
 * weiterzählen — der Aufrufer speichert die Einstellungen. Synchron, damit parallele Anfragen nie dieselbe Nummer bekommen.
 */
function nextBelegNr(prefixKey, nextKey, fallbackPrefix, now = new Date()) {
  const j = belegJahreswechsel(settings[prefixKey] || fallbackPrefix, settings[nextKey], now);
  if (j.gewechselt) console.log(`🗓️  Nummernkreis ${prefixKey}: Jahreswechsel „${settings[prefixKey]}“ → „${j.prefix}“, Zähler beginnt bei 1`);
  // Sicherheitsnetz: eine Nummer, die schon auf einem Beleg steht, wird nie ein zweites Mal vergeben (§ 14 Abs. 4 Nr. 4 UStG) —
  // auch wenn Präfix oder Zähler zurückgesetzt wurden (alter Admin-Tab, Tippfehler, erneuter Jahreswechsel)
  let n = j.next;
  while (belegeVergeben.has(j.prefix + String(n).padStart(4, '0'))) n++;
  if (n !== j.next) console.warn(`⚠️  Nummernkreis ${prefixKey}: ${j.prefix}${String(j.next).padStart(4, '0')} ist schon vergeben – weiter mit ${j.prefix}${String(n).padStart(4, '0')}`);
  const nr = j.prefix + String(n).padStart(4, '0');
  belegeVergeben.add(nr);
  settings[prefixKey] = j.prefix;
  settings[nextKey] = n + 1;
  return nr;
}
/**
 * Eine gezogene Nummer, die nicht an der Bestellung gespeichert werden konnte (Schreibfehler): zurückgeben, wenn seitdem keine
 * weitere gezogen wurde (dann bekommt der nächste Beleg genau diese Nummer), sonst als Lücke mit Grund protokollieren
 * (settings.belegLuecken, Hinweis in der Admin-Übersicht) — der Nummernkreis bleibt so lückenlos oder begründet.
 */
function belegNrFreigeben(prefixKey, nextKey, nr, grund) {
  const m = /^(.*?)(\d{4,})$/.exec(String(nr));
  if (m && settings[prefixKey] === m[1] && Number(settings[nextKey]) === Number(m[2]) + 1) {
    settings[nextKey] = Number(m[2]);
    belegeVergeben.delete(nr);
    console.warn(`⚠️  Belegnummer ${nr} nicht vergeben (${grund}) – wird als nächste wieder verwendet`);
    return;
  }
  const luecke = { nr: String(nr), at: new Date().toISOString(), grund: String(grund).slice(0, 300) };
  settings.belegLuecken = [...(Array.isArray(settings.belegLuecken) ? settings.belegLuecken : []), luecke].slice(-50);
  console.error(`⚠️  Lücke im Nummernkreis: ${nr} nicht vergeben – ${grund}`);
  saveSettings().catch((err) => console.error('Einstellungen konnten nicht gespeichert werden:', err?.message || err));
}
/**
 * Gerade gezogene Rechnungsnummer festhalten (handleComplete) — Nummernkreis ohne Widersprüche: 1. mit Rechnungsdatum und
 * Steuerstatus an der Bestellung speichern (scheitert das, geht die Nummer zurück bzw. die Lücke wird protokolliert,
 * belegNrFreigeben); 2. Zähler speichern (ein Fehler dort schadet nicht mehr: die Nummer steht an der Bestellung und wird nach
 * einem Neustart übersprungen); danach schreibt handleComplete rechnung.html mit genau dieser Nummer. Ein erneuter Aufruf nach
 * einem Fehler setzt mit derselben Nummer fort. Gutschrift und Stornorechnung richten sich später nach order.steuer.
 * Nichts zu zahlen (Gutschein/Guthaben deckt alles): bezahlt erst jetzt, mit dem Abschluss — eine nie abgeschlossene 0-€-Kasse
 * bleibt „offen“ (nicht in der Druckwarteschlange, wird wie jede abgebrochene Kasse aufgeräumt).
 */
async function rechnungFesthalten(order) {
  const nr = order.invoiceNo, at = new Date().toISOString();
  order.invoiceAt = at;
  order.steuer = steuerJetzt();
  if (typeof order.total === 'number' && order.total <= 0 && order.paymentStatus !== 'bezahlt') {
    order.paymentStatus = 'bezahlt';
    order.paidAt = at;
    addHistory(order, order.status, 'Nichts zu zahlen – Betrag durch Gutschein/Guthaben beglichen', 'system');
  }
  try { await writeOrder(order); } catch (err) {
    belegNrFreigeben('invoicePrefix', 'nextInvoice', nr, `Rechnung zu ${order.orderId}: Bestellung nicht speicherbar (${err?.message || err})`);
    throw err;
  }
  await saveSettings().catch((err) => console.error(`Zähler nach Rechnung ${nr} nicht gespeichert (Nummer steht an der Bestellung):`, err?.message || err));
}
/** Alle ausgestellten Belegnummern (Rechnung, Gutschrift, Storno) — beim Start aus den Bestellungen, danach bei jedem Schreiben */
const belegeVergeben = new Set();
function merkeBelege(o) {
  for (const nr of [o?.invoiceNo, o?.reklamation?.gutschriftNo, o?.storno?.nr]) if (nr) belegeVergeben.add(String(nr));
}
/**
 * Präfix aus einem Admin-Patch prüfen (key 'invoicePrefix' | 'creditPrefix') → { prefix, hinweis } — prefix null = nichts ändern.
 * Leer → das aktuelle bleibt (kein Rückfall auf den festen Standard „…-2026-“). Ergibt das Präfix nach dem Jahreswechsel genau
 * das aktuelle, ist es der Stand eines Admin-Tabs, der vor dem automatischen Wechsel geladen wurde → nicht übernehmen (mit
 * Hinweis), sonst stünde beim nächsten Beleg wieder der Jahreswechsel mit Zähler 1 an. Jede andere Jahreszahl vor dem
 * aktuellen Jahr würde den Zähler ebenfalls auf 1 setzen und Nummern doppelt vergeben → 400.
 */
function belegPraefixAusPatch(key, raw, label) {
  const neu = oneLine(raw, 20);
  if (!neu || neu === settings[key]) return { prefix: null };   // leer oder unverändert (auch ein noch nicht umgestelltes Vorjahres-Präfix)
  const j = belegJahreswechsel(neu, 1);
  if (j.prefix === settings[key]) return { prefix: null, hinweis: `${label} „${neu}“ nicht übernommen – der Nummernkreis steht nach dem Jahreswechsel schon auf „${settings[key]}“.` };
  if (j.gewechselt) throw httpError(400, `${label}: Die Jahreszahl in „${neu}“ liegt vor dem aktuellen Jahr – der Zähler würde neu beginnen und Nummern doppelt vergeben.`);
  return { prefix: neu };
}
// ---------------------------------------------------------------------------
// Admin-Benutzer (data/admins.json) — mehrere Zugänge, je mit Rolle:
//   „inhaber“ darf alles; „admin“ darf alles außer Benutzerverwaltung, Zugangsdaten (Admin-Passwort/Benutzer, Wartungs-Kennwort,
//   SMTP-Zugang samt öffentlicher Shop-Adresse, PayPal-Zugang) und Sicherung/Export kompletter Kundendaten. Durchgesetzt im Server:
//   Routen in NUR_INHABER (oben im Request-Handler), Felder der Einstellungen in adminZugangsdatenGeaendert().
//   Mindestens ein aktiver Inhaber bleibt immer (letzten Inhaber nicht löschen, herabstufen, deaktivieren).
// Je Benutzer: { id, name, email, rolle, pwHash (scrypt$salt$hash wie das bisherige Admin-Passwort, optional), passkeys: [{ id
// (Credential-ID, base64url), publicKey (JWK), alg, signCount, transports, name, createdAt, lastUsedAt, rpId, aaguid }], aktiv,
// createdAt, lastLoginAt, userHandle (zufällige, stabile Kennung für Passkeys — keine E-Mail), einladung: { hash, exp, von, email } | null }.
// Migration: Fehlt die Datei, entsteht EIN Inhaber-Konto „Inhaber“ (E-Mail aus den Firmendaten) mit dem bisherigen Admin-Passwort.
// Haupt-Inhaber = erster aktiver Inhaber der Liste. Sein Passwort-Hash steht zusätzlich in settings.adminKeyHash (Rückweg auf eine
// ältere Fassung, ältere Werkzeuge); settings.adminsSync merkt sich den zuletzt abgeglichenen Hash. Weicht adminKeyHash beim Start
// davon ab (ältere Fassung, Klartext-adminKey in settings.json, älteres tools/admin-passwort.mjs), gilt das als neues Passwort des
// Haupt-Inhabers. Der Kopf x-admin-key mit seinem Passwort meldet weiter als Haupt-Inhaber an (Werkzeuge, Prüfskripte, alte Tabs).
// ---------------------------------------------------------------------------
const ADMINS_FILE = path.join(DATA, 'admins.json');
const ADMIN_SITZUNGEN_FILE = path.join(DATA, 'admin-sitzungen.json');
const ADMIN_ROLLEN = ['inhaber', 'admin'];
const ADMIN_PASSKEYS_MAX = 20;
let admins = [];
const saveAdmins = speicherKette(ADMINS_FILE, () => JSON.stringify({ admins }, null, 2));
const neueBenutzerkennung = () => crypto.randomBytes(16).toString('base64url');
/** Eingabe aus einem JSON-Körper als Text — alles andere (Zahl, Objekt, Liste) wird '' (String() auf {"toString":1} wirft sonst) */
const nurText = (v) => (typeof v === 'string' ? v : '');
// Haupt-Inhaber ohne Passwort (nur Passkeys): settings.adminKeyHash bekommt einen gültig aussehenden Hash mit Null-Salz, zu dem es kein
// Passwort gibt — eine ältere Fassung und der Kopf x-admin-key lassen dann niemanden herein
const LEER_SALZ = '0'.repeat(32);
const leerHash = () => `scrypt$${LEER_SALZ}$${crypto.randomBytes(32).toString('hex')}`;
const istLeerHash = (h) => String(h || '').startsWith(`scrypt$${LEER_SALZ}$`);
// Schein-Hash für unbekannte Konten: die Prüfung rechnet gleich lange, es passt nie ein Passwort
const SCHEIN_ADMIN_HASH = `scrypt$${crypto.randomBytes(16).toString('hex')}$${crypto.randomBytes(32).toString('hex')}`;
const hauptInhaber = () => admins.find((a) => a.rolle === 'inhaber' && a.aktiv) || null;
const aktiveInhaber = () => admins.filter((a) => a.rolle === 'inhaber' && a.aktiv).length;
/** Eintrag aus admins.json in Form bringen (unbekannte Felder bleiben, fehlende Kennungen entstehen neu) */
function adminNormal(a) {
  const iso = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null);
  const pk = (Array.isArray(a.passkeys) ? a.passkeys : [])
    .filter((x) => x && typeof x.id === 'string' && /^[A-Za-z0-9_-]{16,1400}$/.test(x.id) && x.publicKey && typeof x.publicKey === 'object' && [-7, -8, -257].includes(x.alg))
    .map((x) => ({
      ...x, signCount: Math.max(0, Math.floor(Number(x.signCount) || 0)),
      transports: Array.isArray(x.transports) ? x.transports.filter((t) => typeof t === 'string').slice(0, 6) : [],
      name: oneLine(x.name, 60) || 'Passkey', createdAt: iso(x.createdAt) || new Date().toISOString(), lastUsedAt: iso(x.lastUsedAt),
    }));
  const e = a.einladung;
  const bekannt = {
    id: typeof a.id === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(a.id) ? a.id : crypto.randomUUID(),
    name: oneLine(a.name, 60) || 'Admin',
    email: String(a.email || '').trim().toLowerCase().slice(0, 254),
    rolle: ADMIN_ROLLEN.includes(a.rolle) ? a.rolle : 'admin',
    aktiv: a.aktiv !== false,
    pwHash: pwHashGueltig(a.pwHash) && !istLeerHash(a.pwHash) ? a.pwHash : null,
    passkeys: pk,
    userHandle: typeof a.userHandle === 'string' && /^[A-Za-z0-9_-]{16,86}$/.test(a.userHandle) ? a.userHandle : neueBenutzerkennung(),
    createdAt: iso(a.createdAt) || new Date().toISOString(),
    lastLoginAt: iso(a.lastLoginAt),
    einladung: e && typeof e === 'object' && typeof e.hash === 'string' && /^[0-9a-f]{64}$/.test(e.hash)
      ? { hash: e.hash, exp: Number(e.exp) || 0, von: oneLine(nurText(e.von), 64), email: nurText(e.email).trim().toLowerCase() } : null,
  };
  // bekannte Felder zuerst (lesbare Datei), unbekannte (z. B. aus einer neueren Fassung) bleiben dahinter erhalten
  return { ...bekannt, ...Object.fromEntries(Object.entries(a).filter(([k]) => !(k in bekannt))) };
}
/** Beim Start nach loadSettings: admins.json lesen (kaputt → Startabbruch wie users.json) bzw. anlegen, Passwort-Abgleich, Sitzungen */
function loadAdmins() {
  adminSitzungen = ladeDatei(ADMIN_SITZUNGEN_FILE, { pruefe: nurObjekt, beiseite: true }) || {};
  const liste = ladeDatei(ADMINS_FILE, {
    pruefe: (v) => { const l = Array.isArray(v) ? v : nurObjekt(v).admins; if (!Array.isArray(l)) throw new Error('Liste „admins“ fehlt'); return l; },
  });
  let geaendert = false;
  if (liste) {
    admins = liste.filter((a) => a && typeof a === 'object' && !Array.isArray(a)).map(adminNormal);
    geaendert = JSON.stringify(admins) !== JSON.stringify(liste);
  } else {
    const mail = String(settings.company?.email || '').trim().toLowerCase();
    admins = [adminNormal({ name: 'Inhaber', email: isEmail(mail) ? mail : '', rolle: 'inhaber', pwHash: settings.adminKeyHash })];
    settings.adminsSync = admins[0].pwHash;
    saveSettings().catch((err) => console.error('Einstellungen konnten nicht gespeichert werden:', err?.message || err));
    geaendert = true;
    console.log(`👤 Admin-Benutzer: Inhaber-Konto „Inhaber“${admins[0].email ? ` (${admins[0].email})` : ''} angelegt (data/admins.json) – das bisherige Admin-Passwort gilt weiter. Passkeys und weitere Benutzer: Admin → Mein Zugang bzw. Benutzer.`);
  }
  const haupt = hauptInhaber();
  if (!haupt) console.warn('👤 ACHTUNG: data/admins.json hat keinen aktiven Inhaber – Shop stoppen, node tools/admin-passwort.mjs <passwort>, Shop starten.');
  else if (pwHashGueltig(settings.adminKeyHash) && !istLeerHash(settings.adminKeyHash) && settings.adminKeyHash !== settings.adminsSync && settings.adminKeyHash !== haupt.pwHash) {
    haupt.pwHash = settings.adminKeyHash;
    adminSitzungenBeenden(haupt.id);
    geaendert = true;
    console.log(`🔐 Admin-Passwort aus settings.json übernommen – es gilt jetzt für den Inhaber „${haupt.name}“ (seine Admin-Sitzungen sind beendet)`);
  }
  if (adminHashSpiegeln()) adminStandardPw = !!haupt?.pwHash && ADMIN_STANDARD_PW.some((pw) => pwHashStimmtSync(pw, haupt.pwHash));
  if (geaendert) saveAdmins().catch(speicherFehler('admins.json'));
  adminSitzungenAufraeumen();
}
/** Passwort-Hash des Haupt-Inhabers nach settings.adminKeyHash spiegeln (Rückweg, Werkzeuge) → true, wenn settings geändert wurde */
function adminHashSpiegeln() {
  const ziel = hauptInhaber()?.pwHash || null;
  if (ziel ? settings.adminKeyHash === ziel && settings.adminsSync === ziel : istLeerHash(settings.adminKeyHash) && settings.adminsSync === settings.adminKeyHash) return false;
  settings.adminKeyHash = ziel || leerHash();
  settings.adminsSync = settings.adminKeyHash;
  adminPlatzhalterSetzen(settings);
  adminCache.clear();
  saveSettings().catch((err) => console.error('Einstellungen konnten nicht gespeichert werden:', err?.message || err));
  return true;
}
/** Neues Admin-Passwort: Text mit 8–200 Zeichen (ohne Leerraum am Rand), keines der früher veröffentlichten Standard-Passwörter */
function adminPwRegel(pw) {
  if (typeof pw !== 'string' || pw.trim().length < 8 || pw.trim().length > 200) return 'Passwort: 8 bis 200 Zeichen';
  if (ADMIN_STANDARD_PW.includes(pw.trim())) return 'Das ist ein früher veröffentlichtes Standard-Passwort – bitte ein eigenes wählen.';
  return null;
}
const passkeyOeffentlich = (pk) => ({ id: pk.id, name: pk.name, createdAt: pk.createdAt, lastUsedAt: pk.lastUsedAt || null, transports: pk.transports || [], rpId: pk.rpId || '' });
/** Benutzer für die Oberfläche — ohne Hash, Schlüssel, Benutzerkennung und Einladungs-Hash */
function adminOeffentlich(a) {
  const now = Date.now();
  return {
    id: a.id, name: a.name, email: a.email, rolle: a.rolle, aktiv: a.aktiv, hatPasswort: !!a.pwHash, passkeys: a.passkeys.map(passkeyOeffentlich),
    eingerichtet: !!(a.pwHash || a.passkeys.length),
    einladungBis: a.einladung && a.einladung.exp > now && a.einladung.email === a.email ? new Date(a.einladung.exp).toISOString() : null,
    createdAt: a.createdAt, lastLoginAt: a.lastLoginAt || null,
    sitzungen: Object.values(adminSitzungen).filter((s) => s.adminId === a.id && adminSitzungGueltig(s, now)).length,
  };
}

// --- Admin-Sitzungen: nach der Anmeldung (Passkey, E-Mail + Passwort, Einladung) gibt der Server ein zufälliges Token aus; der Browser
//   schickt es wie bisher das Passwort im Kopf x-admin-key („s.<Token>“, kein Cookie; die Anmelde-POSTs ohne Kopf nimmt der Server nur als
//   JSON aus der eigenen Seite an, siehe fremdeAnfrage). Gespeichert wird nur der SHA-256 (data/admin-sitzungen.json). Gültig 12 Stunden,
//   nach 2 Stunden ohne Anfrage vorbei; „Abmelden“ beendet sie, Passwortwechsel und Deaktivieren beenden alle Sitzungen des Benutzers.
//   Die letzte Benutzung wird gebündelt (höchstens einmal je Minute) gespeichert.
//   Neue Zugänge (Passkey hinzufügen, Benutzer einladen, neue Einladung) verlangen eine „frische“ Sitzung: höchstens ADMIN_FRISCH_MS nach
//   der Anmeldung oder nach einer Bestätigung mit Passwort bzw. Passkey (ich/bestaetigen) — ein gestohlenes Token wird so nicht zum
//   dauerhaften Zugang. Eine Passkey-Sitzung merkt sich den Passkey (passkeyId): Widerruf bzw. Löschen beendet sie.
const ADMIN_SITZUNG_MS = 12 * STUNDE_MS;
const ADMIN_LEERLAUF_MS = 2 * STUNDE_MS;
const ADMIN_SITZUNGEN_JE_BENUTZER = 20;
const ADMIN_FRISCH_MS = 10 * 60e3;
const SITZUNG_KOPF = /^s\.([A-Za-z0-9_-]{43})$/;
let adminSitzungen = {};   // SHA-256(Token) → { adminId, createdAt, lastUsedAt, via, passkeyId?, bestaetigtAt? }
let adminSitzungenOffen = false;
const saveAdminSitzungen = speicherKette(ADMIN_SITZUNGEN_FILE, () => JSON.stringify(adminSitzungen));
const adminSitzungGueltig = (s, now = Date.now()) => s && s.createdAt > now - ADMIN_SITZUNG_MS && s.lastUsedAt > now - ADMIN_LEERLAUF_MS;
function adminSitzungStarten(a, via, passkeyId = null) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  adminSitzungen[sha256(token)] = { adminId: a.id, createdAt: now, lastUsedAt: now, via, ...(passkeyId ? { passkeyId } : {}) };
  const eigene = Object.entries(adminSitzungen).filter(([, s]) => s.adminId === a.id).sort((x, y) => x[1].createdAt - y[1].createdAt);
  for (const [h] of eigene.slice(0, Math.max(0, eigene.length - ADMIN_SITZUNGEN_JE_BENUTZER))) delete adminSitzungen[h];
  saveAdminSitzungen().catch(speicherFehler('admin-sitzungen.json'));
  return `s.${token}`;
}
/** Token → { admin, hash, daten } oder null (unbekannt, abgelaufen, Benutzer gelöscht oder deaktiviert) */
function adminSitzungPruefen(token) {
  const hash = sha256(token);
  const s = Object.hasOwn(adminSitzungen, hash) ? adminSitzungen[hash] : null;
  if (!s) return null;
  const now = Date.now();
  const a = admins.find((x) => x.id === s.adminId);
  if (!a || !a.aktiv || !adminSitzungGueltig(s, now)) {
    delete adminSitzungen[hash];
    saveAdminSitzungen().catch(speicherFehler('admin-sitzungen.json'));
    return null;
  }
  s.lastUsedAt = now;
  adminSitzungenOffen = true;
  return { admin: a, hash, daten: s };
}
/** Alle Sitzungen eines Benutzers beenden (außer der mit SHA-256 ausser; mit passkeyId nur die mit diesem Passkey geöffneten) → Anzahl */
function adminSitzungenBeenden(adminId, ausser = null, passkeyId = null) {
  let n = 0;
  for (const [h, s] of Object.entries(adminSitzungen)) {
    if (s.adminId === adminId && h !== ausser && (!passkeyId || s.passkeyId === passkeyId)) { delete adminSitzungen[h]; n++; }
  }
  if (n) saveAdminSitzungen().catch(speicherFehler('admin-sitzungen.json'));
  return n;
}
function adminSitzungenAufraeumen(now = Date.now()) {
  let weg = 0;
  for (const [h, s] of Object.entries(adminSitzungen)) {
    if (!s || typeof s !== 'object' || !adminSitzungGueltig(s, now) || !admins.some((a) => a.id === s.adminId && a.aktiv)) { delete adminSitzungen[h]; weg++; }
  }
  if (weg || adminSitzungenOffen) { adminSitzungenOffen = false; saveAdminSitzungen().catch(speicherFehler('admin-sitzungen.json')); }
}
setInterval(() => adminSitzungenAufraeumen(), 60e3).unref();

// --- Passkeys: Challenges einmalig, 5 Minuten gültig, nur im Speicher (Zweck, Benutzer, rpId und Herkunft hängen daran).
//   rpId = Hostname der öffentlichen Shop-Adresse (settings.mail.publicUrl, nur https); ruft man den Admin direkt über localhost auf
//   (Entwicklung/Prüfung, ohne Proxy), gilt „localhost“ mit http(s)://localhost:<port>. Über http mit IP (Testserver) gibt es keine Passkeys.
const PASSKEY_CHALLENGE_MS = 5 * 60e3;
const PASSKEY_START_IP_MAX = 60;   // neue Passkey-Vorgänge je IP in 15 Minuten
const passkeyChallenges = new Map();   // id → { challenge, zweck, adminId?, rpId, origins, exp }
function challengeAusgeben(daten) {
  const now = Date.now();
  for (const [k, c] of passkeyChallenges) if (c.exp < now) passkeyChallenges.delete(k);
  while (passkeyChallenges.size >= 5000) passkeyChallenges.delete(passkeyChallenges.keys().next().value);
  const id = crypto.randomBytes(18).toString('base64url'), challenge = crypto.randomBytes(32).toString('base64url');
  passkeyChallenges.set(id, { ...daten, challenge, exp: now + PASSKEY_CHALLENGE_MS });
  return { id, challenge };
}
/** Challenge holen und sofort entwerten (auch bei falschem Zweck) → Daten oder null */
function challengeNehmen(id, zweck) {
  const c = typeof id === 'string' ? passkeyChallenges.get(id) : undefined;
  if (c) passkeyChallenges.delete(id);
  return c && c.zweck === zweck && c.exp >= Date.now() ? c : null;
}
function shopUrl() {
  try { const u = new URL(String(settings.mail?.publicUrl || '')); return ['http:', 'https:'].includes(u.protocol) ? u : null; } catch { return null; }
}
function passkeyRp(req) {
  const host = String(req.headers.host || '').trim().toLowerCase();
  if (!TRUST_PROXY && /^localhost(:\d{1,5})?$/.test(host)) return { rpId: 'localhost', origins: [`http://${host}`, `https://${host}`] };
  const u = shopUrl();
  if (!u || u.protocol !== 'https:' || !/[a-z]/.test(u.hostname) || u.hostname.includes(':') || /^[\d.]+$/.test(u.hostname)) return null;
  return { rpId: u.hostname, origins: [u.origin] };
}
/** Adresse, über die Passkeys gehen (Hinweis im Admin) — die öffentliche https-Adresse, sonst leer */
const passkeyAdresse = () => { const u = shopUrl(); return u?.protocol === 'https:' ? u.origin : ''; };
const passkeyNichtHier = () => `Passkeys gehen nur über ${passkeyAdresse() || 'die öffentliche https-Adresse des Shops (Admin → E-Mail → Öffentliche Shop-Adresse)'} – hier bitte mit Passwort anmelden.`;
/** Passkey zu einer Credential-ID (alle Benutzer) → { admin, passkey } oder null */
function passkeyFinden(id) {
  if (typeof id !== 'string' || !id) return null;
  for (const a of admins) { const pk = a.passkeys.find((x) => x.id === id); if (pk) return { admin: a, passkey: pk }; }
  return null;
}
/** Registrierung prüfen und als Passkey von a speichern (wirft WebAuthnFehler mit lesbarer Meldung) */
function passkeyRegistrieren(a, c, antwort, name) {
  const reg = registrierungPruefen({ antwort, challenge: c.challenge, origins: c.origins, rpId: c.rpId });
  if (passkeyFinden(reg.id)) throw new WebAuthnFehler('doppelt', 'Dieser Passkey ist schon hinterlegt.');
  if (a.passkeys.length >= ADMIN_PASSKEYS_MAX) throw new WebAuthnFehler('voll', `Höchstens ${ADMIN_PASSKEYS_MAX} Passkeys je Benutzer – bitte erst einen löschen.`);
  const pk = { id: reg.id, publicKey: reg.publicKey, alg: reg.alg, signCount: reg.signCount, transports: reg.transports, name: oneLine(name, 60) || 'Passkey',
    createdAt: new Date().toISOString(), lastUsedAt: null, rpId: c.rpId, aaguid: reg.aaguid };
  a.passkeys.push(pk);
  return pk;
}
/**
 * Passkey-Antwort (Anmeldung/Bestätigung) gegen eine Challenge prüfen; erlaubt = nur Passkeys dieses Benutzers (Bestätigung).
 * → { admin, passkey } — Zähler und letzte Benutzung sind dann schon aktualisiert (Speichern beim Aufrufer). Wirft WebAuthnFehler.
 */
function passkeyAssertionPruefen(c, antwort, erlaubt = null) {
  if (!c) throw new WebAuthnFehler('challenge', 'Anfrage abgelaufen oder schon benutzt – bitte noch einmal versuchen.');
  const t = passkeyFinden(antwort?.rawId ?? antwort?.id);   // nur Text (passkeyFinden prüft den Typ)
  if (!t || (erlaubt && t.admin !== erlaubt)) throw new WebAuthnFehler('unbekannt', 'Dieser Passkey ist hier nicht (mehr) hinterlegt.');
  try {
    const erg = anmeldungPruefen({ antwort, challenge: c.challenge, origins: c.origins, rpId: c.rpId, passkey: t.passkey, userHandle: t.admin.userHandle });
    // Zähler 0 nach gespeichertem Zähler > 0: angenommen (Vorgabe: abgelehnt wird nur, wenn beide zählen), aber gemeldet — so meldet sich
    // z. B. eine Kopie, die keinen Zähler führt; der gespeicherte Zähler bleibt stehen
    if (erg.zaehlerNull) console.warn(`🔐 Hinweis: Passkey „${t.passkey.name}“ von „${t.admin.name}“ meldet den Zähler 0 (gespeichert ${t.passkey.signCount}) – ungewöhnlich für diesen Passkey. Wenn das nicht an einem Gerätewechsel liegt: den Passkey unter Benutzer bzw. Mein Zugang prüfen und ggf. löschen.`);
    t.passkey.signCount = erg.signCount;
  } catch (err) {
    if (err?.code === 'zaehler') console.warn(`🔐 ACHTUNG: Passkey „${t.passkey.name}“ von „${t.admin.name}“ meldet einen Zähler-Rückschritt (gespeichert ${t.passkey.signCount}) – womöglich kopiert. Anmeldung abgelehnt; den Passkey unter Benutzer bzw. Mein Zugang prüfen und ggf. löschen.`);
    throw Object.assign(err, { admin: t.admin });
  }
  t.passkey.lastUsedAt = new Date().toISOString();
  return t;
}

// --- Einladungen: einmaliger Link (Token nur als SHA-256 gespeichert, EINLADUNG_STUNDEN gültig, nach Benutzung ungültig) auf die
//   Einrichtungsseite im Admin (/admin?einladung=…): Passwort setzen und/oder Passkey anlegen. Fehlgriffe je IP gebremst.
//   Die Einladung hängt an der Adresse, an die sie ging: Ändert der Inhaber die E-Mail oder deaktiviert er den Zugang, ist sie weg
//   (benutzer/aendern) — und ein Link gilt ohnehin nur, solange die Adresse im Konto noch dieselbe ist (einladungPruefen).
const EINLADUNG_MS = EINLADUNG_STUNDEN * STUNDE_MS;
const EINLADUNG_FEHL_IP = 20;
function einladungAusstellen(a, von) {
  const token = crypto.randomBytes(32).toString('base64url');
  a.einladung = { hash: sha256(token), exp: Date.now() + EINLADUNG_MS, von: von?.id || '', email: a.email };
  return `${baseUrlFor(settings)}/admin?einladung=${token}`;
}
/** Token → Benutzer (aktiv, Einladung offen) | null | 'gebremst' — alle Benutzer werden durchgesehen (keine Zeitmessung) */
function einladungPruefen(ip, token) {
  const key = `admin-einladung:${ip}`;
  if (rateLimitReached(key, EINLADUNG_FEHL_IP)) return 'gebremst';
  const t = nurText(token);
  let found = null;
  if (/^[A-Za-z0-9_-]{43}$/.test(t)) {
    const h = Buffer.from(sha256(t), 'hex'), now = Date.now();
    for (const a of admins) {
      const e = a.einladung;
      if (e && /^[0-9a-f]{64}$/.test(e.hash) && crypto.timingSafeEqual(h, Buffer.from(e.hash, 'hex')) && e.exp > now && a.aktiv && !!a.email && e.email === a.email) found = a;
    }
  }
  if (!found) forgotLimited(key, EINLADUNG_FEHL_IP);
  return found;
}
async function einladungSenden(a, von, link) {
  const name = kontoMailName(a.name);
  try {
    const m = adminEinladung({ name, email: a.email, von: von?.name || '', rolle: a.rolle, link, wartung: wartungAktiv(), settings, baseUrl: baseUrlFor(settings) });
    const r = await mailer.queue({ to: { name, email: a.email }, subject: m.subject, text: m.text, html: m.html, kind: 'admin-einladung', ref: a.id });
    return { status: r?.status || 'eingereiht', error: r?.error || '' };
  } catch (err) {
    console.error('Einladungsmail fehlgeschlagen:', err?.message || err);
    return { status: 'fehler', error: 'Die Einladungsmail ließ sich nicht verschicken.' };
  }
}

// ---------------------------------------------------------------------------
// Admin-Anmeldung je Anfrage (adminAnmeldung, ganz oben im Request-Handler): Kopf x-admin-key mit
//   - „s.<Token>“ → Admin-Sitzung (siehe oben; eine gültige Sitzung kommt auch aus einer gebremsten IP durch — das Token ist nicht zu erraten),
//   - sonst Passwort des Haupt-Inhabers (abwärtsverträglich: Werkzeuge, Prüfskripte, Tabs von vor dem Update) — mit den Bremsen von früher:
// Ein richtig geprüftes Passwort merkt sich der Server als SHA-256 bis ADMIN_CACHE_MS nach der letzten Anfrage, damit nicht jede
// Admin-Anfrage scrypt rechnet. Fehlversuche je IP (IPv6: /64) bremsen: nach ADMIN_FEHL_IP in 15 Minuten 429 — auch mit richtigem
// Passwort von dieser IP, sonst ginge das Raten weiter. Gezählt wird jede Prüfung schon beim Start (bremsePlatz) und bei richtigem
// Passwort wieder freigegeben: parallel abgeschickte Versuche zählen so sofort, aus einer IP laufen nie mehr als ADMIN_FEHL_IP Prüfungen.
// Gesamtbremse: liegen insgesamt ADMIN_FEHL_GESAMT Fehlversuche im Fenster (verteilter Angriff, mindestens 10 Netze), hat jede IP nur
// noch einen Fehlversuch frei — wer sich nicht vertippt, kommt immer durch. Die Prüfung läuft in einer eigenen Vorrang-Warteschlange
// (scryptAsync) und wartet, solange derselbe Anschluss schon PRUEF_JE_NETZ Prüfungen laufen hat (pruefPlatz). Ist auch das voll, gibt
// es 503 „Gerade ist sehr viel los“ ohne Zählung — nicht 429 „falsche Passwörter“ (die Admin-Oberfläche meldet sich bei 429 ab).
// Dieselben Zähler gelten für die Anmeldung mit E-Mail + Passwort und mit Passkey (adminFehlPlatz).
// isAdmin(req) liest danach nur das Ergebnis; adminVon(req) = angemeldeter Benutzer, isInhaber(req) = Rolle „inhaber“.
// ---------------------------------------------------------------------------
const ADMIN_FEHL_IP = 10;
const ADMIN_FEHL_GESAMT = 100;
const ADMIN_CACHE_MS = 5 * 60e3;
const adminCache = new Map();        // SHA-256(Passwort) → { bis, id, pwHash } (gilt nur, solange Haupt-Inhaber und Hash gleich sind)
const adminPruefungen = new Map();   // IP|SHA-256(Passwort) → laufende Prüfung (gleichzeitige Anfragen eines Tabs rechnen nur einmal)
const adminAnfragen = new WeakMap(); // Anfrage → { admin, via: 'sitzung' | 'kopf', sitzung?: SHA-256 des Tokens, daten?: Sitzungseintrag }
/** → 'ok' | 'falsch' | 'gebremst' | 'ueberlast' | 'ohne' (kein Kopf) */
async function adminAnmeldung(req) {
  const k = req.headers['x-admin-key'];
  if (typeof k !== 'string' || !k) return 'ohne';
  const sm = SITZUNG_KOPF.exec(k);
  if (sm) {
    const s = adminSitzungPruefen(sm[1]);
    if (!s) return 'falsch';
    adminAnfragen.set(req, { admin: s.admin, via: 'sitzung', sitzung: s.hash, daten: s.daten });
    return 'ok';
  }
  const ip = clientIp(req), kIp = `admin-fehl:${ip}`;
  const h = sha256(k), now = Date.now(), schluessel = `${ip}|${h}`;
  // Läuft für dieselbe IP gerade die Prüfung desselben Passworts (Admin lädt mehreres gleichzeitig), wird sie mitgenutzt — das ist
  // kein weiterer Rateversuch; sonst sperrte die Reservierung der ersten Anfrage die zweite (nach Tippfehlern oder bei Gesamtbremse)
  let pruefung = adminPruefungen.get(schluessel);
  if (!pruefung) {
    // Bremse vor dem Cache: sonst käme ein gesperrter Rater mit dem richtigen (gerade gemerkten) Passwort doch durch
    const breit = rateLimitReached('admin-fehl', ADMIN_FEHL_GESAMT);
    if (rateLimitReached(kIp, breit ? 1 : ADMIN_FEHL_IP)) return 'gebremst';
    const haupt = hauptInhaber();
    const c = adminCache.get(h);
    if (c && c.bis > now && haupt && c.id === haupt.id && c.pwHash === haupt.pwHash) {   // gleitend: 5 min nach der letzten Anfrage
      c.bis = now + ADMIN_CACHE_MS;
      adminAnfragen.set(req, { admin: haupt, via: 'kopf' });
      return 'ok';
    }
    const tIp = bremsePlatz(kIp, breit ? 1 : ADMIN_FEHL_IP);
    if (!tIp) return 'gebremst';
    const tAlle = bremsePlatz('admin-fehl', ADMIN_FEHL_GESAMT);
    const id = haupt?.id || null, hash = haupt?.pwHash || null;   // ohne Haupt-Inhaber mit Passwort passt keines (gerechnet wird trotzdem)
    pruefung = (async () => {
      if (k.length > 200) return false;
      const pp = await pruefPlatz(ip);
      if (!pp) return null;
      try { return (await pwHashStimmt(k, hash || SCHEIN_ADMIN_HASH, true)) && !!hash ? { id, pwHash: hash } : false; } finally { pp(); }
    })()
      .catch((err) => (err?.code === 'ueberlast' ? null : false))
      .then((stimmt) => {
        if (stimmt !== false) { bremseFrei(kIp, tIp); bremseFrei('admin-fehl', tAlle); }   // richtig oder nicht geprüft → kein Fehlversuch
        else adminFehlMelden(ip);
        return stimmt;
      });
    adminPruefungen.set(schluessel, pruefung);
    pruefung.finally(() => adminPruefungen.delete(schluessel));
  }
  const erg = await pruefung;
  if (erg === null) return 'ueberlast';
  if (erg) {
    // inzwischen Passwort gewechselt oder anderer Haupt-Inhaber → gilt nicht mehr
    const a = hauptInhaber();
    if (!a || a.id !== erg.id || a.pwHash !== erg.pwHash) return 'falsch';
    if (adminCache.size > 20) adminCache.clear();
    adminCache.set(h, { bis: now + ADMIN_CACHE_MS, id: a.id, pwHash: a.pwHash });
    adminAnfragen.set(req, { admin: a, via: 'kopf' });
    return 'ok';
  }
  return 'falsch';
}
/** Grenze der Fehlversuche einer IP gerade erreicht → einmal laut melden */
function adminFehlMelden(ip) {
  if (rateLimitReached(`admin-fehl:${ip}`, ADMIN_FEHL_IP) && !forgotLimited(`admin-warn:${ip}`, 1)) {
    console.warn(`🔐 Admin: ${ADMIN_FEHL_IP} Fehlversuche (Passwort/Passkey) von ${ip} – Anmeldung von dort 15 Minuten gesperrt`);
  }
}
/**
 * Anmeldeversuch (E-Mail + Passwort, Passkey, Passwort-Bestätigung) in der Admin-Bremse belegen — dieselben Zähler wie der Kopf
 * x-admin-key → { frei() (richtig: Platz zurück), fehl() (falsch: Platz bleibt belegt) } oder null (gebremst)
 */
function adminFehlPlatz(ip) {
  const kIp = `admin-fehl:${ip}`, breit = rateLimitReached('admin-fehl', ADMIN_FEHL_GESAMT);
  if (adminGebremst(ip)) return null;
  const tIp = bremsePlatz(kIp, breit ? 1 : ADMIN_FEHL_IP);
  if (!tIp) return null;
  const tAlle = bremsePlatz('admin-fehl', ADMIN_FEHL_GESAMT);
  return { frei: () => { bremseFrei(kIp, tIp); bremseFrei('admin-fehl', tAlle); }, fehl: () => adminFehlMelden(ip) };
}
/** Nur nachsehen (ohne zu zählen): ist die Admin-Anmeldung von dieser IP gerade gebremst? */
function adminGebremst(ip) {
  return rateLimitReached(`admin-fehl:${ip}`, rateLimitReached('admin-fehl', ADMIN_FEHL_GESAMT) ? 1 : ADMIN_FEHL_IP);
}
/**
 * POSTs der Admin-Zugangsrouten nur als JSON aus der eigenen Seite. Content-Type application/json ist keine „einfache“ Anfrage: Eine
 * fremde Seite bekäme dafür einen CORS-Preflight, den der Shop nicht erlaubt — ohne diese Prüfung könnte sie per no-cors-POST (text/plain)
 * Fehlversuche auslösen und so die Admin-Anmeldung der IP ihres Besuchers sperren. Sec-Fetch-Site (moderne Browser) zusätzlich: nur
 * same-origin bzw. none; Werkzeuge ohne diesen Kopf gehen durch. → null oder { status, error }
 */
function fremdeAnfrage(req) {
  const ct = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (ct !== 'application/json') return { status: 415, error: 'Bitte als JSON senden (Content-Type: application/json).' };
  const sfs = req.headers['sec-fetch-site'];
  if (sfs !== undefined && sfs !== 'same-origin' && sfs !== 'none') return { status: 403, error: 'Anfrage von einer fremden Seite abgelehnt.' };
  return null;
}
const isAdmin = (req) => adminAnfragen.has(req);
/** Admin-Sitzung frisch (kurz nach Anmeldung oder Bestätigung, ADMIN_FRISCH_MS) — das Kopf-Passwort beweist sich bei jeder Anfrage neu */
const adminFrisch = (req) => { const info = adminAnfragen.get(req); return !!info && (info.via === 'kopf' || Math.max(info.daten?.createdAt || 0, info.daten?.bestaetigtAt || 0) > Date.now() - ADMIN_FRISCH_MS); };
const adminVon = (req) => adminAnfragen.get(req)?.admin || null;
const isInhaber = (req) => adminVon(req)?.rolle === 'inhaber';
// Routen nur für den Inhaber — zentral oben im Request-Handler geprüft (403 für die Rolle „admin“). Neue Admin-Routen mit
// Zugangsdaten, Benutzern, Komplett-Exporten von Kundendaten oder Geld- und Finanzauswertungen (Gewinn, Marge, Kosten — z. B. ein Reiter
// „Financial Deep Dive“) hier eintragen; alles andere steht der Rolle „admin“ offen (Felder der Einstellungen: adminZugangsdatenGeaendert)
// Empfehlungsprogramm: Einstellungen (Sätze), Auszahlungen (erledigen, Guthaben-Code, selbst anlegen), ihr CSV-Export und das Freischalten
// persönlicher Links/Codes (mit Rabatt) sind Geld und Bankdaten → nur der Inhaber; eigene Sätze, Sperren und Änderungen an einer
// Freischaltung prüft die Route /api/admin/empfehlung/teilnehmer selbst (den Anzeigenamen ändern darf auch ein Admin, wie die Galerie-Moderation)
const NUR_INHABER = [/^\/api\/admin\/benutzer(\/|$)/, /^\/api\/admin\/export$/, /^\/api\/admin\/orders\.csv$/,
  /^\/api\/admin\/empfehlung\/(einstellungen|anlegen|auszahlung|auszahlungen\.csv|freischalten|freischaltung-ende|partner-mail)$/,
  // Finanzen (Umsatz, Gewinn, Kostensätze, CSV, Schalter „nicht in der Auswertung“) — Geschäftszahlen nur für den Inhaber
  /^\/api\/admin\/finanzen(\.csv|\/.*)?$/];
const NUR_INHABER_FEHLER = { ok: false, code: 'rolle', error: 'Das darf nur der Inhaber.' };
/**
 * Einstellungen speichern mit Rolle „admin“: ändert der (geprüfte) Patch Zugangsdaten? → Bereich als Text, sonst ''.
 * Geschützt: SMTP-Zugang (Host, Port, Verschlüsselung, Benutzer, Passwort, selbstsignierte Zertifikate) und die öffentliche
 * Shop-Adresse (Links in Mails samt Einladungs- und Reset-Links, Passkey-Domain), PayPal-Zugang (Client-ID, Secret, Sandbox),
 * Wartungs-Kennwort — und, weil sie Geld bzw. Meldungen still umleiten könnten, die Bankverbindung des Shops (IBAN, BIC, Bank,
 * Inhaber:in = Empfänger jeder Vorkasse-Überweisung auf Rechnung, Bestätigung und Danke-Ansicht) sowie Absender- und Meldeadressen der
 * Shop-Mails (Admin-Adresse für Kopien neuer Bestellungen, Widerrufe und Anfragen, Reply-To, Absender-Adresse und -Name; die E-Mail-
 * Adresse des Shops — Impressum, Widerruf per Mail, Ersatz für eine leere Admin-Adresse). Schalter wie
 * „E-Mail-Versand aktiv“, „Kopie an mich“, „PayPal anbieten“ oder „Wartungsmodus an/aus“ bleiben erlaubt. Der Inhaber braucht für
 * all das eine frische Sitzung (adminFrisch); eine geänderte Bankverbindung oder Meldeadresse meldet zielAenderungMelden.
 */
// Vergleichsformen — so, wie der Wert wirkt (Speichern bzw. Versand), nicht wie er dasteht: Unveränderte Werte, die die Oberfläche oder
// ein älterer Stand anders schreibt (IBAN mit/ohne Leerzeichen, Groß/Klein, doppelte Leerzeichen, leer statt fehlend), sind nie eine
// Änderung — sonst bekäme eine Mitarbeiterin bei jedem Speichern 403 und der Inhaber eine falsche Hinweis-Mail. IBAN/BIC ohne Leerzeichen
// in Großbuchstaben, Bank und Inhaber:in wie sanitizeCompany (eine Zeile, Leerraum zusammengefasst), Adressen ohne Groß/Klein (adminTo
// als Liste), Absender-Name wie der Mailer (leer = „formsam“, lib/mailer.js fromOf; die Oberfläche zeigte für leer „formsam“ an)
const ohneLeer = (v) => String(v ?? '').replace(/\s+/g, '').toUpperCase();
const adressListe = (v) => String(v ?? '').split(/[,;]/).map((x) => x.trim().toLowerCase()).filter(Boolean).join(',');
const BANK_FELDER = { iban: ohneLeer, bic: ohneLeer, bank: (v) => oneLine(v, COMPANY_TEXT.bank), owner: (v) => oneLine(v, COMPANY_TEXT.owner) };
// E-Mail-Adresse des Shops: Impressum, Widerrufsbelehrung (Widerruf per Mail) und Ersatz für die Admin-Adresse (adminEmpfaenger)
const FIRMA_MAIL_FELDER = { email: (v) => String(v ?? '').trim().toLowerCase() };
const FIRMA_MAIL_BEREICH = 'E-Mail-Adresse des Shops';
const MAIL_ZIEL_FELDER = { adminTo: adressListe, replyTo: (v) => String(v ?? '').trim().toLowerCase(), from: (v) => String(v ?? '').trim().toLowerCase(),
  fromName: (v) => String(v ?? '').trim() || DEFAULT_SETTINGS.mail.fromName };
// Öffentliche Shop-Adresse wie mailAus sie speichert (nur der Ursprung) — ein älterer Stand mit „/“ am Ende ist keine Änderung
const shopAdresse = (v) => { const t = String(v ?? '').trim(); try { return t ? new URL(t).origin : ''; } catch { return t.replace(/\/+$/, ''); } };
const BANK_BEREICH = 'Bankverbindung', MAIL_ZIEL_BEREICH = 'Absender- und Meldeadressen der Shop-Mails';
/** Vorprüfung am rohen Patch (vor allen anderen Prüfungen — sonst käme z. B. „SMTP-Passwort neu eingeben“ statt der Rollen-Meldung) */
function adminZugangImPatch(patch) {
  // Objekte/Listen (aus JSON) gelten als Änderung — String()/Number() darauf könnten werfen ({"toString":1})
  const obj = (v) => v !== null && typeof v === 'object';
  const t = (v) => (obj(v) ? '\u0000' : String(v ?? '').trim()), url = (v) => (obj(v) ? '\u0000' : shopAdresse(v));
  const anders = (felder, neu, alt) => Object.entries(felder).some(([k, f]) => neu[k] !== undefined && (obj(neu[k]) || f(neu[k]) !== f(alt?.[k])));
  const m = patch.mail, pp = patch.paypal, w = patch.wartung, co = patch.company;
  if (m && typeof m === 'object') {
    const cur = mailSettings(settings.mail);
    if ((m.pass !== undefined && m.pass !== '') || ['host', 'user', 'secure'].some((k) => m[k] !== undefined && t(m[k]) !== t(cur[k]))
      || (m.port !== undefined && (obj(m.port) || Number(m.port) !== Number(cur.port))) || (m.allowSelfSigned !== undefined && !!m.allowSelfSigned !== !!cur.allowSelfSigned)) return 'E-Mail-Zugang (SMTP)';
    if (m.publicUrl !== undefined && url(m.publicUrl) !== url(cur.publicUrl)) return 'Öffentliche Shop-Adresse';
    if (anders(MAIL_ZIEL_FELDER, m, cur)) return MAIL_ZIEL_BEREICH;
  }
  if (co && typeof co === 'object' && anders(BANK_FELDER, co, settings.company)) return BANK_BEREICH;
  if (co && typeof co === 'object' && anders(FIRMA_MAIL_FELDER, co, settings.company)) return FIRMA_MAIL_BEREICH;
  if (pp && typeof pp === 'object') {
    const cur = settings.paypal || {};
    if ((pp.secret !== undefined && pp.secret !== '') || (pp.clientId !== undefined && t(pp.clientId) !== t(cur.clientId))
      || (pp.sandbox !== undefined && !!pp.sandbox !== !!cur.sandbox)) return 'PayPal-Zugangsdaten';
  }
  if (w && typeof w === 'object' && w.kennwort !== undefined && w.kennwort !== '') return 'Wartungs-Kennwort';
  return '';
}
/** Nach der Prüfung aller Felder: geprüfte neue Stände (null = nicht im Patch) gegen die gespeicherten → Bereich als Text, sonst '' */
function adminZugangsdatenGeaendert({ mailNeu, paypalNeu, wartungNeu, companyNeu = null }) {
  const anders = (felder, neu, alt) => Object.entries(felder).some(([k, f]) => f(neu?.[k]) !== f(alt?.[k]));
  if (mailNeu) {
    const vorher = mailSettings(settings.mail);
    for (const k of ['host', 'port', 'secure', 'user', 'pass', 'allowSelfSigned']) if (String(mailNeu[k] ?? '') !== String(vorher[k] ?? '')) return 'E-Mail-Zugang (SMTP)';
    if (shopAdresse(mailNeu.publicUrl) !== shopAdresse(vorher.publicUrl)) return 'Öffentliche Shop-Adresse';
    if (anders(MAIL_ZIEL_FELDER, mailNeu, vorher)) return MAIL_ZIEL_BEREICH;
  }
  if (companyNeu && anders(BANK_FELDER, companyNeu, settings.company || {})) return BANK_BEREICH;
  if (companyNeu && anders(FIRMA_MAIL_FELDER, companyNeu, settings.company || {})) return FIRMA_MAIL_BEREICH;
  if (paypalNeu) {
    const vorher = settings.paypal || {};
    if (String(paypalNeu.clientId ?? '') !== String(vorher.clientId ?? '').trim() || String(paypalNeu.secret ?? '') !== String(vorher.secret ?? '')
      || !!paypalNeu.sandbox !== !!vorher.sandbox) return 'PayPal-Zugangsdaten';
  }
  if (wartungNeu && wartungNeu.hash !== settings.wartung?.hash) return 'Wartungs-Kennwort';
  return '';
}
/** IBAN für Hinweis-Mails und Protokoll: Länderkennung, Prüfziffern und die letzten 4 Zeichen */
const ibanMaskiert = (v) => { const c = ohneLeer(v); return c ? `${c.slice(0, 4)} … ${c.slice(-4)}` : ''; };
/**
 * Nach dem Speichern der Einstellungen: Bankverbindung oder Absender-/Meldeadressen geändert → Protokollzeile und Hinweis-Mail an
 * alle aktiven Inhaber (ihre eigene Admin-E-Mail) und an die bisherige Admin-Adresse (vorher.empfaenger) — nicht nur an die neue.
 */
async function zielAenderungMelden(vorher, wer) {
  const aenderungen = [];
  const label = { iban: 'IBAN', bic: 'BIC', bank: 'Bank', owner: 'Inhaber:in (Empfänger der Überweisungen)', email: 'E-Mail-Adresse des Shops (Impressum, Widerruf)', adminTo: 'Admin-Adresse (Kopien und Meldungen)', replyTo: 'Antwort-Adresse (Reply-To)', from: 'Absender-Adresse', fromName: 'Absender-Name' };
  for (const [k, f] of Object.entries({ ...BANK_FELDER, ...FIRMA_MAIL_FELDER })) {
    if (f(vorher.company[k]) !== f(settings.company?.[k])) aenderungen.push([label[k], k === 'iban' ? ibanMaskiert(vorher.company[k]) : vorher.company[k], k === 'iban' ? ibanMaskiert(settings.company?.[k]) : settings.company?.[k]]);
  }
  const mailJetzt = mailSettings(settings.mail);
  for (const [k, f] of Object.entries(MAIL_ZIEL_FELDER)) {
    if (f(vorher.mail[k]) !== f(mailJetzt[k])) aenderungen.push(k === 'fromName' ? [label[k], f(vorher.mail[k]), f(mailJetzt[k])] : [label[k], vorher.mail[k], mailJetzt[k]]);
  }
  if (!aenderungen.length) return;
  const name = wer ? `„${wer.name}“ (${wer.rolle === 'inhaber' ? 'Inhaber' : 'Admin'})` : 'unbekannt';
  console.warn(`🏦 Einstellungen: ${aenderungen.map(([k]) => k).join(', ')} geändert von ${name}`);
  const an = new Map();
  for (const a of admins) if (a.aktiv && a.rolle === 'inhaber' && isEmail(a.email || '')) an.set(String(a.email).toLowerCase(), { name: kontoMailName(a.name), email: a.email });
  for (const e of vorher.empfaenger) if (!an.has(e.email)) an.set(e.email, e);
  if (!an.size) return;
  const m = adminZielGeaendert({ aenderungen, wer: name, am: new Date().toISOString(), settings, baseUrl: baseUrlFor(settings) });
  await mailer.queue({ to: [...an.values()], subject: m.subject, text: m.text, html: m.html, kind: 'admin-hinweis', ref: 'einstellungen' });
}
// Je Anfrage (AsyncLocalStorage um den Request-Handler): angemeldeter Admin-Benutzer — addHistory schreibt seinen Namen als „wer“
const anfrageKontext = new AsyncLocalStorage();
const adminImKontext = () => anfrageKontext.getStore()?.admin || null;
/** Name des Admin-Benutzers für Protokollzeilen */
const adminName = (req) => { const a = adminVon(req); return a ? `„${a.name}“` : 'unbekannt'; };
function adminAnmeldeLog(ok, art, ip, a, grund = '') {
  if (ok) console.log(`🔐 Admin-Anmeldung: „${a.name}“ (${a.rolle}) per ${art} von ${ip}`);
  else console.warn(`🔐 Admin-Anmeldung fehlgeschlagen (${art}${grund ? `: ${grund}` : ''})${a ? ` – Konto „${a.name}“` : ''} von ${ip}`);
}

// ---------------------------------------------------------------------------
// Zugriffsschlüssel für Belege und Modelldateien (orders/<ID>/rechnung.html, gutschrift.html, *.stl, *.3mf)
//   Neue Bestellungen bekommen order.accessKey (16 Zufallsbytes, base64url). Die Dateien gibt es nur mit ?k=<accessKey>
//   (Links in Kasse, Mails, Konto, Admin), mit dem Admin-Passwort im Header x-admin-key oder — bei Bestellungen von vor
//   dem Schlüssel (ohne accessKey) — wie bisher allein über die Bestellnummer. Falscher/fehlender Schlüssel → 404 wie bei
//   einer unbekannten Bestellung. Upload und Abschluss in der Kasse (/api/order/<ID>/stl|complete) verlangen den Schlüssel
//   ebenfalls (Header x-order-key), sonst könnte, wer eine Bestellnummer errät, Druckdateien austauschen oder den Link holen.
//   Fehlgriffe (404) auf /orders/ und /api/order/ zählen je IP; nach ORDER_MISS_MAX in 15 Minuten gibt es 429 — außer mit
//   gültigem Schlüssel oder Admin-Header (ein 128-Bit-Schlüssel lässt sich nicht erraten; gebremst wird das Durchprobieren
//   von Bestellnummern). Der Schlüssel steht nie in Logs, im CSV-/JSON-Export oder in öffentlichen APIs.
// ---------------------------------------------------------------------------
const ORDER_MISS_MAX = 20;
const newAccessKey = () => crypto.randomBytes(16).toString('base64url');
const sha256Buf = (s) => crypto.createHash('sha256').update(String(s)).digest();
/** Schlüssel passt zur Bestellung? Vergleich in konstanter Zeit (über SHA-256, damit auch die Länge nichts verrät) */
function accessKeyMatches(order, k) {
  const key = typeof order?.accessKey === 'string' ? order.accessKey : '';
  if (!key || typeof k !== 'string' || !k) return false;
  return crypto.timingSafeEqual(sha256Buf(k), sha256Buf(key));
}
/** Schlüssel aus der Anfrage: Header x-order-key (Kasse) oder ?k= (Links) */
const requestOrderKey = (req, url) => String(req.headers['x-order-key'] || url.searchParams.get('k') || '');
/**
 * Zugriff auf eine Bestellung über ihre Nummer → 'ok' | 'miss' (404) | 'gesperrt' (429).
 * order = gelesene Bestellung oder null (unbekannt/unzulässig); offen(order) = Zugriff ohne Schlüssel erlaubt.
 * Jeder Fehlgriff zählt für die IP-Sperre; Admin-Header und gültiger Schlüssel kommen immer durch.
 */
function orderZugriff(req, url, order, offen) {
  if (isAdmin(req)) return order ? 'ok' : 'miss';   // Admin: weder Sperre noch Zählung
  if (order && accessKeyMatches(order, requestOrderKey(req, url))) return 'ok';
  const key = `order-miss:${clientIp(req)}`;
  if (rateLimitReached(key, ORDER_MISS_MAX)) return 'gesperrt';
  if (order && offen(order)) return 'ok';
  forgotLimited(key, ORDER_MISS_MAX);
  return 'miss';
}
const TOO_MANY = { ok: false, error: 'Zu viele Anfragen – bitte in 15 Minuten noch einmal versuchen.' };
/** Belege/Modelle: ohne Schlüssel nur Altbestand (Bestellungen von vor dem Schlüssel) */
const dateiOffen = (o) => !o.accessKey;
/**
 * Kasse (Upload/Abschluss): ohne Schlüssel nur Altbestand und — bis zum Abschluss — Bestellungen aus einem Shop-Tab, der vor
 * der Umstellung geladen wurde (cart.js ohne Schlüssel, order.kasseOhneSchluessel). Kann nach der Übergangszeit entfallen.
 */
const kasseOffen = (o) => !o.accessKey || (o.kasseOhneSchluessel === true && !o.completedAt);
/** Relativer Link auf eine Datei der Bestellung (Rechnung, Gutschrift, Modell) — mit ?k=, sobald die Bestellung einen Schlüssel hat */
function orderFileUrl(order, file) {
  const u = `/orders/${encodeURIComponent(order.orderId)}/${encodeURIComponent(file)}`;
  return order.accessKey ? `${u}?k=${encodeURIComponent(order.accessKey)}` : u;
}
/** Bestellung ohne Zugriffsschlüssel (JSON-Backup): der Schlüssel ist ein Geheimnis wie das Admin-Passwort */
const ohneSchluessel = (o) => { const { accessKey, ...rest } = o || {}; return rest; };

async function readOrder(id) {
  return normalizeOrder(JSON.parse(await readFile(path.join(ORDERS, id, 'order.json'), 'utf8')));
}
// Lesen-Ändern-Schreiben je Bestellung serialisieren, damit parallele Requests (Admin-Klicks, Mail-Hooks
// nach der Antwort) einander nicht überschreiben:  const release = await lockOrder(id); try { … } finally { release(); }
const orderLocks = new Map();
function lockOrder(id) {
  const prev = orderLocks.get(id) || Promise.resolve();
  let release;
  const mine = new Promise((r) => { release = r; });
  const chain = prev.then(() => mine);
  orderLocks.set(id, chain);
  return prev.then(() => () => {
    release();
    if (orderLocks.get(id) === chain) orderLocks.delete(id);
  });
}
/**
 * Migration beim Lesen (ohne Schreiben): Bestellhistorie, Druckstatus je Position,
 * Versandfelder. Sehr alte Bestellungen (Einzelmodell ohne `lines`) bekommen eine
 * synthetische Position, damit Admin und Druckzettel sie einheitlich anzeigen können.
 */
function normalizeOrder(order) {
  if (!order || typeof order !== 'object') return order;
  if (!order.status) order.status = 'neu';
  if (!order.payment) order.payment = 'vorkasse';
  if (!order.paymentStatus) order.paymentStatus = 'offen';
  if (!order.customer && (order.name || order.email)) {
    order.customer = { name: order.name || '', email: order.email || '', street: '', zip: '', city: '', note: order.notes || '' };
  }
  if (!Array.isArray(order.lines)) {
    order.lines = order.config ? [{
      product: order.config.product || 'eierbecher', qty: order.qty || 1, saucer: !!order.config.saucer,
      config: order.config, colorName: order.colorName || order.config.colorName || '',
      stlFile: order.stlFile || '', legacy: true,
    }] : [];
  }
  for (const l of order.lines) {
    if (!l.print || !PRINT_STATES.includes(l.print.status)) l.print = { status: 'offen' };
  }
  if (order.carrier === undefined) order.carrier = '';
  if (order.paidAt === undefined) order.paidAt = null;
  if (order.shippedAt === undefined) order.shippedAt = null;
  if (order.trackingNo === undefined) order.trackingNo = '';
  if (order.adminNote === undefined) order.adminNote = '';
  if (order.completedAt === undefined) order.completedAt = null;   // Zeitpunkt des (ersten) /complete
  if (!order.mailsSent || typeof order.mailsSent !== 'object') order.mailsSent = {};   // { bestaetigung|Status|reklamation:<Phase>: ISO }
  if (!order.reklamation || typeof order.reklamation !== 'object') order.reklamation = null;   // Reklamation/Rückversand/Gutschrift
  if (!Array.isArray(order.widerrufe)) order.widerrufe = [];   // [{ ref, at }] — Widerrufe über die Widerrufsfunktion, deren E-Mail zur Bestellung passte
  if (!order.aktion || typeof order.aktion !== 'object') order.aktion = null;   // { id, name, prozent, ersparnis } — Bestellungen vor den Aktionen: null
  if (!Array.isArray(order.aktionen)) order.aktionen = [];   // alle betroffenen Aktionen (Format wie aktion + produkte/muster) — ältere Bestellungen: [] (orderAktionen() fällt auf aktion zurück)
  if (!Array.isArray(order.history)) {
    order.history = [{ at: order.createdAt, status: 'neu', note: 'Bestellung eingegangen', by: 'system' }];
    if (order.payment === 'paypal' && order.paymentStatus === 'bezahlt') {
      order.history.push({ at: order.createdAt, status: 'neu', note: 'Zahlung per PayPal', by: 'kunde' });
    } else if (paypalPrueft(order)) {
      // Einzug bei PayPal noch in Prüfung (PENDING, handleCheckout) — Grund wie von PayPal gemeldet (status_details.reason)
      const grund = order.paypalAusstehend.grund ? ` (${order.paypalAusstehend.grund})` : '';
      order.history.push({ at: order.createdAt, status: 'neu', note: `Zahlung per PayPal${grund}: ${PAYPAL_PRUEFT_ADMIN}`, by: 'system' });
    }
    if (order.status !== 'neu') {
      order.history.push({ at: order.createdAt, status: order.status, note: 'Status nachgetragen (vor Einführung der Historie)', by: 'admin' });
    }
  }
  return order;
}
function addHistory(order, status, note, by = 'admin') {
  if (!Array.isArray(order.history)) order.history = [];
  const entry = { at: new Date().toISOString(), status, by };
  if (note) entry.note = String(note).slice(0, 300);
  // wer: Name des angemeldeten Admin-Benutzers (Nachvollziehbarkeit) — nur bei Einträgen „admin“ aus einer Admin-Anfrage
  const wer = by === 'admin' ? adminImKontext() : null;
  if (wer) entry.wer = wer.name;
  order.history.push(entry);
  return entry;
}
/** Setzt den Bestellstatus inkl. Historie und Zeitstempeln; liefert true, wenn sich etwas geändert hat. */
function setOrderStatus(order, status, note, by = 'admin') {
  if (!STATUSES.includes(status) || order.status === status) return false;
  order.status = status;
  if (status === 'bezahlt' && order.paymentStatus !== 'bezahlt') {
    order.paymentStatus = 'bezahlt';
    order.paidAt = order.paidAt || new Date().toISOString();
  }
  if (status === 'versendet') order.shippedAt = new Date().toISOString();
  addHistory(order, status, note || `Status → ${STATUS_LABELS[status]}`, by);
  return true;
}
const orderIsPaid = (o) => o.status === 'bezahlt' || (o.status === 'neu' && o.paymentStatus === 'bezahlt');
/**
 * Kasse nie abgeschlossen (angelegt, aber kein /complete — Upload gescheitert, Tab geschlossen, oder sie läuft gerade): keine
 * Rechnung, keine Bestätigung, kein Vertrag. Gleiche Regel wie kasseAbgebrochen() im Admin und die Sperre der Zahlungserinnerung.
 */
const kasseNieAbgeschlossen = (o) => !o.completedAt && !o.invoiceNo && (o.status || 'neu') === 'neu';
/** Admin will eine nie abgeschlossene Kasse als bezahlt buchen oder im Ablauf weiterschieben → Meldung (sonst '') */
function kasseOffenSperre(order, status, paymentStatus) {
  if (!kasseNieAbgeschlossen(order)) return '';
  if (paymentStatus !== 'bezahlt' && (status === undefined || status === 'neu' || status === 'storniert')) return '';
  return 'Die Kasse dieser Bestellung wurde nie abgeschlossen (keine Rechnung, keine Bestätigung an die Kundschaft) – sie lässt sich nicht als bezahlt buchen oder weiterbearbeiten. ' +
    (order.paymentStatus === 'bezahlt'
      ? 'Sie ist schon bezahlt (PayPal): bitte stornieren und die Zahlung erstatten; für einen echten Auftrag bestellt die Kundschaft neu.'
      : paypalPrueft(order)
        ? 'Sie ist per PayPal bezahlt, PayPal prüft die Zahlung aber noch: bitte stornieren und die Zahlung in PayPal erstatten, sobald sie dort abgeschlossen ist; für einen echten Auftrag bestellt die Kundschaft neu.'
        : 'Ohne Zahlung ist nichts zu tun: Der Shop löscht sie nach 14 Tagen selbst (Druckdateien nach 48 Stunden). Für einen echten Auftrag bestellt die Kundschaft neu.');
}
// ---------------------------------------------------------------------------
// Admin aus veralteten Tabs (Handy und Rechner gleichzeitig): Jede Bestelländerung des Admins schickt den Stand mit, auf dem sie
// beruht (stand = Status, Zahlung, Sendungsnummer, Versender, Notiz, wie sie der Tab geladen hat). Weicht er ab → 409 „Inzwischen
// geändert – bitte neu laden“ samt aktuellem Stand. Ohne stand (Tab von vor diesem Update) wird wie bisher angenommen; den
// Statuswechsel prüft der Server aber immer (statusWechselFehler) — so setzt auch ein alter Tab keinen Status mehr zurück.
// Hintergrund-Schreibvorgänge (Mail-Vermerke, Aufräumen) gehören nicht zum Stand und lösen daher keinen Konflikt aus.
// ---------------------------------------------------------------------------
const STATUS_FLOW = ['neu', 'bezahlt', 'im-druck', 'gedruckt', 'versendet', 'abgeschlossen'];
const STAND_FELDER = {
  status: (v) => String(v || 'neu'), paymentStatus: (v) => (v === 'bezahlt' ? 'bezahlt' : 'offen'),
  trackingNo: (v) => String(v ?? ''), carrier: (v) => String(v ?? ''), adminNote: (v) => String(v ?? ''),
};
/** Stimmt der mitgeschickte Stand (nur die enthaltenen Felder) mit der Bestellung überein? Kein Stand = alter Tab → ja */
function standPasst(order, stand) {
  if (stand === undefined || stand === null) return true;
  return Object.entries(STAND_FELDER).every(([k, norm]) => !(k in stand) || norm(stand[k]) === norm(order[k]));
}
const standUngueltig = (stand) => stand !== undefined && stand !== null && (typeof stand !== 'object' || Array.isArray(stand));
/**
 * Statuswechsel durch den Admin erlaubt? null = ja, sonst Meldung (409). Erlaubt: vorwärts (auch übersprungen, z. B. Versand direkt
 * nach „Bezahlt“), Stornieren, „Storno aufheben“ (nur → Neu, Sperre siehe stornoAufhebenSperre) und das Zurücknehmen einer
 * versehentlich verbuchten Zahlung (Bezahlt → Neu zusammen mit Zahlung „offen“, solange kein Druck läuft). Rückschritte sonst nie.
 */
function statusWechselFehler(order, nach, { zahlungOffen = false } = {}) {
  const von = order.status || 'neu';
  if (von === nach || nach === 'storniert') return null;
  if (von === 'storniert') return nach === 'neu' ? null : 'Die Bestellung ist storniert – erst „Storno aufheben“ (zurück auf „Neu“), bitte neu laden.';
  if (STATUS_FLOW.indexOf(nach) > STATUS_FLOW.indexOf(von)) return null;
  if (von === 'bezahlt' && nach === 'neu' && zahlungOffen) {
    return (order.lines || []).some((l) => l.print?.status && l.print.status !== 'offen')
      ? 'Zurück auf „Neu“ geht nur, solange noch keine Position im Druck ist – bitte neu laden.' : null;
  }
  return `„${STATUS_LABELS[nach] || nach}“ geht nicht mehr: Die Bestellung steht inzwischen auf „${STATUS_LABELS[von] || von}“ – bitte neu laden.`;
}
// Atomar (Temp-Datei + rename): ein paralleles listOrders()/readOrder() sieht nie eine halb geschriebene Datei
async function writeOrder(order) {
  // writeFileAtomic räumt die Temp-Datei auf, wenn Schreiben oder Umbenennen scheitert
  await writeFileAtomic(path.join(ORDERS, order.orderId, 'order.json'), JSON.stringify(order, null, 2));
  trackCouponUse(order);
  merkeBelege(order);
  galerieBestellungMerken(order);   // Entwürfe-Galerie: „x-mal bestellt“ (bezahlt, nicht storniert, nicht vom Ersteller)
}

// ---------------------------------------------------------------------------
// Guthaben-Gutscheine (Gutschrift aus einer Reklamation: coupon.guthaben = true, Typ „fixed“): ein Betrag, der über
// mehrere Bestellungen aufgebraucht wird — ohne das wäre ein Erstattungs-Code beliebig oft einlösbar. Eingelöst ist, was
// nicht stornierte Bestellungen mit diesem Code abgezogen haben; die Zahl kommt aus den Bestelldateien (beim Start
// eingelesen, bei jedem writeOrder aktualisiert) — ein veralteter Admin-Stand kann den Gutschein so nicht „auffüllen“.
// Fest eingelöst ist eine Bestellung erst mit dem Abschluss der Kasse (completedAt bzw. Rechnungsnummer) oder bezahlt
// (PayPal); eine angelegte, aber nie abgeschlossene Kasse (Upload fehlgeschlagen, Tab geschlossen) hält den Betrag nur
// GUTHABEN_RESERVIERUNG_MS lang fest — sonst wäre das Guthaben blockiert, bis jemand die verwaiste Bestellung storniert.
// Der Abschluss prüft danach noch einmal (handleComplete), ob der Betrag inzwischen anderweitig eingelöst wurde.
// Normale Rabattcodes (OSTERN10 …) bleiben unbegrenzt einlösbar.
// ---------------------------------------------------------------------------
const GUTHABEN_RESERVIERUNG_MS = 2 * 3600e3;
// Gutscheine mit Höchstzahl (maxEinloesungen): eine offene Vorkasse-Kasse hält ihren Platz nur 30 Minuten (Checkout, Upload, Abschluss
// dauern meist wenige Minuten; der Abschluss prüft ohnehin nach) — sonst hielten nie abgeschlossene Kassen mit Wegwerf-Adressen eine
// „die ersten 50“-Aktion für alle anderen dauerhaft belegt. Laufende PayPal-Zahlungen halten ihn 2 Stunden ab ihrem Klick, ab dem
// Einzug fest (einzug, siehe paypalEinzugSperre). Neue Kassen mit einem solchen Gutschein je IP und Code: HOECHSTZAHL_KASSE_IP_MAX
// verschiedene E-Mail-Adressen je Stunde (hoechstzahlGebremst) — wiederholte Klicks und die Vorkasse derselben Kundin zählen nie neu.
const HOECHSTZAHL_RESERVIERUNG_MS = 30 * 60e3;
const HOECHSTZAHL_KASSE_IP_MAX = 3;
// CODE (groß) → Map(orderId bzw. 'paypal:<ID>' → { off, fest, at, email, einzug? }) — einzug: PayPal-Zahlung eingezogen bzw. gerade im
// Einzug (oder unklar): zählt wie eine feste Einlösung, bis die Bestellung sie übernimmt bzw. paypalPending sie aufräumt
const couponUse = new Map();
function trackCouponUse(order) {
  const id = order?.orderId;
  if (!id) return;
  for (const m of couponUse.values()) m.delete(id);
  const code = String(order.coupon?.code || '').trim().toUpperCase();
  if (!code || order.status === 'storniert') return;
  if (!couponUse.has(code)) couponUse.set(code, new Map());
  couponUse.get(code).set(id, {
    off: Number(order.coupon.off) || 0,
    // bezahlt zählt nur mit echtem Betrag (PayPal) — eine Bestellung über 0 € (Guthaben deckt alles) hält es bis zum Abschluss nur fest
    fest: !!order.completedAt || !!order.invoiceNo || zahlungFest(order),
    at: Date.parse(order.createdAt) || Date.now(),
    email: String(order.customer?.email || '').trim().toLowerCase() || null,   // Kundin (maxEinloesungen: eigene Reservierungen zählen nicht)
  });
}
/**
 * Zahlung mit echtem Betrag ist da oder unterwegs: bezahlt — oder per PayPal eingezogen, aber bei PayPal noch in Prüfung
 * (order.paypalAusstehend, Einzug PENDING). Gutschein und Guthaben stehen dann fest wie bei einer bezahlten Bestellung (Preisgarantie
 * aus /api/paypal/create; der Abschluss bricht eine solche Bestellung nie ab, einloesungGesperrt).
 */
const zahlungFest = (o) => Number(o?.total) > 0 && (o.paymentStatus === 'bezahlt' || (o.payment === 'paypal' && !!o.paypalAusstehend));
/** Einlösung aus couponUse entfernen (z. B. die Reservierung einer PayPal-Kasse, sobald die Bestellung sie übernimmt) */
const untrackCouponUse = (id) => { for (const m of couponUse.values()) m.delete(id); };
const isGuthaben = (c) => !!c?.guthaben && c.type === 'fixed';
/**
 * Gutschein-Liste aus dem Admin übernehmen, ohne Guthaben zu verlieren: Guthaben-Codes (guthaben: true) legt nur der Server an
 * (Reklamation „gutschein“ erledigen). Ein Admin-Tab, der vor der Gutschrift geladen wurde, kennt den neuen Code nicht — fehlt er
 * im Patch, bleibt er trotzdem stehen. Löschen nur ausdrücklich über loeschen (Codes aus dem 🗑 des Admins).
 * Kommt ein Guthaben-Code im Patch vor, bleiben die vom Server gesetzten Felder (Code, Art, Wert, Notiz) — aus dem Admin kommt nur
 * „aktiv“ (Mindestbestellwert 0 und „mit Aktion“ erzwingt gutscheineAus; der Admin zeigt beides nicht änderbar). Ein Eintrag mit
 * guthaben: true, den der Server nicht als Guthaben kennt (umbenannt, veralteter Tab nach dem Löschen), wird verworfen — sonst
 * entstünde neues Guthaben ohne Gutschrift.
 */
function mergeCoupons(alt, neu, loeschen) {
  const key = (x) => String(x ?? '').trim().toUpperCase();
  const weg = new Set((Array.isArray(loeschen) ? loeschen : []).map(key));
  const guthaben = new Map((alt || []).filter((c) => c && typeof c === 'object' && c.guthaben && !weg.has(key(c.code))).map((c) => [key(c.code), c]));
  const out = [], drin = new Set();
  for (const c of neu) {
    if (!c || typeof c !== 'object') continue;
    const k = key(c.code), g = guthaben.get(k);
    if (g) {
      if (drin.has(k)) continue;   // doppelt im Patch → einmal
      out.push({ ...c, code: g.code, type: g.type, value: g.value, guthaben: true, ...(g.note !== undefined ? { note: g.note } : {}) });
    } else if (c.guthaben) continue;
    else out.push(c);
    drin.add(k);
  }
  for (const [k, g] of guthaben) if (!drin.has(k)) out.push(g);
  return out;
}
/** Gutschein aus den Einstellungen zu einem Code (ohne Groß/Klein, ohne active-Prüfung) oder null */
const couponByCode = (code) => (settings.coupons || []).find((x) => String(x?.code || '').trim().toUpperCase() === String(code || '').trim().toUpperCase()) || null;
/** Einlösung zählt fest: abgeschlossen bzw. bezahlt (fest) oder eine PayPal-Zahlung, die eingezogen ist bzw. gerade eingezogen wird (einzug) */
const einloesungFest = (e) => !!(e.fest || e.einzug);
/**
 * Restwert eines Guthaben-Gutscheins: Wert − Summe der zählenden Einlösungen, auf Cent, nie negativ. Es zählen feste (einloesungFest)
 * und offene Reservierungen (Kasse bzw. PayPal-Zahlung, jünger als GUTHABEN_RESERVIERUNG_MS) anderer Kundinnen — je E-Mail-Adresse
 * höchstens EINMAL (die größte, und nur, soweit sie über das hinausgeht, was dieselbe Adresse schon fest eingelöst hat): Wer dreimal auf
 * „Jetzt kaufen“ tippt bzw. nach einem geschlossenen PayPal-Fenster mit einer neuen Zahlung bestellt, hält ihr Guthaben einmal. ohne =
 * orderId bzw. 'paypal:<ID>', die nicht mitzählt (Nachprüfung beim Abschluss). email = Kundin der Kasse (Quote, Checkout, PayPal-Anlage, Abschluss):
 * Ihre eigenen offenen Kassen und nicht eingezogenen PayPal-Zahlungen zählen für sie nicht — eine abgebrochene Kasse, ein geschlossenes
 * PayPal-Fenster oder ein Gerätewechsel sperrte ihr Guthaben sonst 2 Stunden. Doppelt einlösen kann sie es trotzdem nicht: geprüft wird
 * beim Geld — der Abschluss (einloesungGesperrt) und der PayPal-Einzug (paypalEinzugSperre) zählen feste Einlösungen und eingezogene
 * bzw. gerade einziehende PayPal-Zahlungen, auch eigene, und vermerken die eigene im selben Schritt. email = null (Admin, Storno
 * aufheben): alle.
 */
function couponRest(c, { ohne = null, email = null } = {}) {
  const now = Date.now(), mail = String(email || '').trim().toLowerCase();
  let used = 0;
  const fest = new Map(), offen = new Map();   // E-Mail-Adresse → Summe der festen Einlösungen; Adresse (sonst Kennung) → größte offene Reservierung
  for (const [id, e] of couponUse.get(String(c?.code || '').trim().toUpperCase()) || []) {
    if (id === ohne) continue;
    if (einloesungFest(e)) { used += e.off; if (e.email) fest.set(e.email, (fest.get(e.email) || 0) + e.off); continue; }
    if (now - e.at >= GUTHABEN_RESERVIERUNG_MS || (mail && e.email === mail)) continue;   // abgelaufen bzw. eigene offene
    const wer = e.email || id;
    offen.set(wer, Math.max(offen.get(wer) || 0, e.off));
  }
  for (const [wer, off] of offen) used += Math.max(0, off - (fest.get(wer) || 0));
  return Math.max(0, Math.round(((Number(c?.value) || 0) - used) * 100) / 100);
}
/**
 * Zählende Einlösungen eines Codes für maxEinloesungen normaler Gutscheine: feste (einloesungFest: abgeschlossen, per PayPal bezahlt,
 * PayPal-Zahlung eingezogen bzw. im Einzug) einzeln, dazu offene Reservierungen anderer Kundinnen — Vorkasse-Kassen jünger als
 * HOECHSTZAHL_RESERVIERUNG_MS, PayPal-Zahlungen jünger als GUTHABEN_RESERVIERUNG_MS — je E-Mail-Adresse höchstens EIN Platz, egal wie
 * oft sie klickt, und keiner, wenn dieselbe Adresse den Code schon fest eingelöst hat (ein nach dem geschlossenen PayPal-Fenster liegen
 * gebliebenes X neben der bezahlten Y hält keinen zweiten Platz; würde X doch noch eingezogen, prüft das paypalEinzugSperre). Eigene
 * offene Reservierungen (gleiche E-Mail-Adresse, auch nicht eingezogene PayPal-Zahlungen) zählen nicht — eine gescheiterte Kasse, ein
 * geschlossenes PayPal-Fenster oder ein Gerätewechsel sperrte sonst ihren eigenen Gutschein; dass sie ihn so nicht doppelt bekommt,
 * prüfen der Abschluss (einloesungGesperrt) und der PayPal-Einzug (paypalEinzugSperre). email = null (Vorschau /api/quote, Kundin noch
 * unbekannt): nur feste. ohne = orderId bzw. 'paypal:<ID>', die nicht mitzählt (Nachprüfung beim Abschluss).
 */
function couponEinloesungen(c, { ohne = null, email = null } = {}) {
  const now = Date.now(), mail = String(email || '').trim().toLowerCase();
  let n = 0;
  const fest = new Set(), offen = new Set();   // E-Mail-Adressen mit fester Einlösung; Adressen (sonst Kennung) mit offener Reservierung
  for (const [id, e] of couponUse.get(String(c?.code || '').trim().toUpperCase()) || []) {
    if (id === ohne) continue;
    if (einloesungFest(e)) { n++; if (e.email) fest.add(e.email); continue; }
    const fenster = id.startsWith('paypal:') ? GUTHABEN_RESERVIERUNG_MS : HOECHSTZAHL_RESERVIERUNG_MS;
    if (!mail || e.email === mail || now - e.at >= fenster) continue;
    offen.add(e.email || id);
  }
  for (const wer of offen) if (!fest.has(wer)) n++;
  return n;
}
/**
 * Darf diese Bestellung ihren Gutschein bzw. ihr Guthaben jetzt fest einlösen? → null oder { code, note, error } (409).
 * Guthaben: Rest ohne diese Bestellung reicht noch. Höchstzahl (maxEinloesungen): feste Einlösungen (auch eingezogene PayPal-Zahlungen)
 * und offene Kassen anderer Kundinnen — handleComplete prüft das unmittelbar vor der Rechnungsnummer und vermerkt die Einlösung im
 * selben Schritt als fest (trackCouponUse), damit ein gleichzeitiger Abschluss einer zweiten Kasse bzw. ein PayPal-Einzug sie schon
 * sieht. Eigene nicht eingezogene PayPal-Zahlungen zählen nicht (Vorkasse nach geschlossenem PayPal-Fenster geht) — wird eine davon
 * danach doch noch eingezogen, lehnt der Einzug ab, ohne abzubuchen (paypalEinzugSperre). Per PayPal bezahlte Bestellungen sind schon
 * fest (geprüft beim Einzug) — auch mit einem Einzug, den PayPal noch prüft (zahlungFest).
 */
function einloesungGesperrt(order) {
  if (!order.coupon || zahlungFest(order) || order.status === 'storniert') return null;
  // Empfehlungsprogramm: Partner-Rabatt nur, solange die Freischaltung der Person noch gilt (beendet, gesperrt, Programm aus → abbrechen)
  // — nicht die aktuelle Rabatthöhe; ein inzwischen geänderter Code derselben Person ist in Ordnung. Auch mit „Link für alle“ zählt
  // nur die Freischaltung (der Rabatt gehört zu ihr). Per PayPal bezahlt → oben schon null (Preisgarantie).
  if (order.coupon.empfehlung === true) {
    if (partnerRabattGilt(order)) return null;
    return { code: 'gutschein', note: `Kasse abgebrochen: Empfehlungscode „${order.coupon.code}“ gilt inzwischen nicht mehr`,
      error: `Der Code „${order.coupon.code}“ gilt inzwischen nicht mehr – bitte starte die Kasse neu.` };
  }
  const gc = couponByCode(order.coupon.code);
  if (!gc) return null;
  if (isGuthaben(gc)) {
    if (couponRest(gc, { ohne: order.orderId, email: order.customer?.email }) + 0.005 >= euro(order.coupon.off)) return null;
    return { code: 'guthaben', note: `Kasse abgebrochen: Guthaben „${gc.code}“ wurde inzwischen anderweitig eingelöst`,
      error: `Dein Guthaben „${gc.code}“ wurde inzwischen eingelöst – bitte starte die Kasse neu.` };
  }
  if (gc.maxEinloesungen > 0 && !order.invoiceNo
    && couponEinloesungen(gc, { ohne: order.orderId, email: order.customer?.email }) >= gc.maxEinloesungen) {
    return { code: 'gutschein', note: `Kasse abgebrochen: Gutschein „${gc.code}“ ist inzwischen vergeben (höchstens ${gc.maxEinloesungen}-mal einlösbar)`,
      error: `Der Gutschein „${gc.code}“ ist inzwischen vergeben – bitte starte die Kasse neu.` };
  }
  return null;
}
/** Partner-Rabatt einer Bestellung noch gültig? Freischaltung der zugeordneten Person besteht und ihr Link gilt */
function partnerRabattGilt(order) {
  const uid = order?.empfehlung && typeof order.empfehlung === 'object' ? order.empfehlung.userId : null;
  const e = uid ? empfehlerVon(uid, { link: true }) : null;
  return !!e && e.partner === true;
}
/**
 * Neue Kasse mit einem Gutschein mit Höchstzahl (Vorkasse-Checkout, PayPal-Anlage): gebremst? Gezählt werden VERSCHIEDENE E-Mail-Adressen
 * je Anschluss und Code in der Stunde, nicht Klicks — dieselbe Kundin (wiederholte PayPal-Klicks, danach Vorkasse) zählt nie neu und
 * wird nie gebremst; eine weitere Adresse nach HOECHSTZAHL_KASSE_IP_MAX schon (Wegwerf-Adressen halten so höchstens 3 Plätze je
 * Anschluss). Zählt sonst gleich mit — aufrufen erst, wenn die Kasse angelegt wird.
 */
function hoechstzahlGebremst(ip, c, email) {
  const k = `${ip}|${String(c.code || '').trim().toUpperCase()}`;
  const kundin = `kasse-hoechstzahl-kundin:${k}|${String(email || '').trim().toLowerCase()}`;
  if (rateLimitReached(kundin, 1, STUNDE_MS)) return false;   // diese Adresse zählt in dieser Stunde schon
  if (forgotLimited(`kasse-hoechstzahl:${k}`, HOECHSTZAHL_KASSE_IP_MAX, STUNDE_MS)) return true;
  forgotLimited(kundin, 1, STUNDE_MS);
  return false;
}
const HOECHSTZAHL_GEBREMST = (c) => ({ ok: false, error: `Mit dem Gutschein „${c.code}“ wurden von deinem Anschluss gerade mehrere Bestellungen begonnen – bitte versuch es in einer Stunde noch einmal oder bestell ohne den Gutschein.` });
/** Gutschein mit Höchstzahl ist ausgeschöpft (computeTotals, /api/paypal/create) */
const gutscheinVergeben = (c) => `Gutschein „${c.code}“ ist bereits vergeben – er war ${c.maxEinloesungen === 1 ? 'nur einmal' : `nur ${c.maxEinloesungen}-mal`} einlösbar.`;
/**
 * Gutschein bzw. Guthaben ausgeschöpft, und die Kundin hat selbst eine PayPal-Zahlung damit, deren Einzug noch nicht geklärt ist
 * (paypalUnklar: zählt fest, sie kann abgebucht sein) → diese Meldung statt „vergeben“/„eingelöst“, sonst null
 */
function eigeneUnklareZahlung(c, email) {
  const mail = String(email || '').trim().toLowerCase();
  for (const [k, e] of (mail && couponUse.get(String(c.code || '').trim().toUpperCase())) || []) {
    if (!e.einzug || e.email !== mail || !k.startsWith('paypal:') || !paypalUnklar.has(k.slice(7))) continue;
    return `Deine PayPal-Zahlung mit „${c.code}“ wird gerade noch geklärt – bitte bezahl nicht noch einmal. Hat PayPal nichts abgebucht, ist ${isGuthaben(c) ? 'dein Guthaben' : 'der Gutschein'} meist innerhalb einer halben Stunde wieder frei; ist die Kasse von eben noch offen, tipp dort auf „Zahlung prüfen“.`;
  }
  return null;
}
/** Heutiges Datum in deutscher Zeit als „JJJJ-MM-TT“ (Vergleich mit gueltigBis eines Gutscheins) */
const heuteBerlin = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(d);
/** Restwerte aller Guthaben-Gutscheine { CODE: Rest } für den Admin */
const guthabenRest = () => Object.fromEntries(settings.coupons.filter(isGuthaben).map((c) => [String(c.code).trim().toUpperCase(), couponRest(c)]));
/** Beim Start: Guthaben-Einlösungen, vergebene Belegnummern und verbrauchte PayPal-Zahlungen aus allen Bestellungen einlesen */
async function loadCouponUse() {
  for (const o of await listOrders()) {
    trackCouponUse(o); merkeBelege(o); galerieBestellungMerken(o, { start: true });
    if (typeof o.paypalOrderId === 'string' && o.paypalOrderId) paypalVerbraucht.add(o.paypalOrderId);   // PayPal-Zahlung verbraucht (handleCheckout)
  }
  galerieBestelltNeuZaehlen();   // Entwürfe-Galerie: „x-mal bestellt“ aus den Bestellungen
}
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
/** Produktname einer Position: „Vase“, „Eierbecher“, „Lampenschirm“ (Druckzettel, Bestellhistorie, Rechnung) */
const PRODUKT_NAMEN = { vase: 'Vase', eierbecher: 'Eierbecher', lampe: 'Lampenschirm' };
const produktName = (l) => PRODUKT_NAMEN[l?.product] || 'Eierbecher';
/** Ware einer Bestellung in der Mehrzahl: „Vasen“, „Lampenschirme“, „Vasen und Lampenschirme“ (Beschreibung bei PayPal) */
const warenWort = (lines) => [['vase', 'Vasen'], ['eierbecher', 'Eierbecher'], ['lampe', 'Lampenschirme']].filter(([k]) => (lines || []).some((l) => l?.product === k)).map(([, n]) => n).join(' und ') || 'Vasen';
/**
 * Bezeichnung einer Position (Rechnung, CSV); mitAktion: „Aktion „Name“ −16 % (Normalpreis 24,90 €)“ anhängen — die Rechnung zeigt das als eigene Zeile.
 * mitAufpreis = false: „· Aufpreis Farbe/…“ weglassen — die Rechnung nennt die Aufpreise mit Beträgen in der Hinweiszeile darunter.
 */
function itemLabel(it, { mitAktion = false, mitAufpreis = true } = {}) {
  const c = it.config || {};
  const sur = surchargeList(it).filter((x) => x.key !== 'gravur').map((x) => x.label);
  if (it.product === 'lampe') return `${lampenText(c)} · ${it.colorName || ''} · ${LAMPEN_HINWEIS_KURZ}` + (mitAufpreis && sur.length ? ` · Aufpreis ${sur.join('/')}` : '');
  const patt = { glatt: 'Glatt', rippen: 'Rippen', wellen: 'Wellen', zickzack: 'Zickzack', querwellen: 'Querwellen', lamellen: 'Lamellen', gehaemmert: 'Gehämmert', skelett: 'Voronoi', koralle: 'Fjordwelle' }[c.pattern] || c.pattern;
  // Farbschrift: Schriftfarbe mit Namen (an der Bestellung, ältere Bestellungen über die Farbliste) — „3MF, 2 Filamente“ steht nur auf dem Druckzettel
  const schriftfarbe = c.textStyle === 'farbe' ? (it.textColorName || colorByRef(c.textColor, null)?.name || '') : '';
  return `${produktName(it)} „${PRESET_LABELS[c.preset] || c.preset || ''}“ · ${patt}` +
    ` · ${c.height} mm · ${it.colorName || ''}` +
    (c.text ? ` · Gravur „${c.text}“${{ gehaemmert: ' (gehämmert)', gestanzt: ' (gestanzt)', kissen: ' (Kissen)', farbe: ` (Farbschrift${schriftfarbe ? `, Schriftfarbe ${schriftfarbe}` : ''})` }[c.textStyle] || ''}` : '') +
    (c.rim && c.rim !== 'glatt' && RIM_LABELS[c.rim] ? ` · ${RIM_LABELS[c.rim]}` : '') +
    (it.saucer ? ' · mit Untersetzer' : '') +
    (it.code ? ` · Design-Code ${it.code}` : '') +
    // Aufpreise (Muster/Farbschrift/Farbe) nur wenn > 0 — Gravur/Untersetzer stehen schon im Label
    (mitAufpreis && sur.length ? ` · Aufpreis ${sur.join('/')}` : '') +
    (mitAktion && it.aktionProzent > 0 ? ` · Aktion${it.aktionName ? ` „${it.aktionName}“` : ''} −${it.aktionProzent} % (Normalpreis ${money(it.uvp)})` : '');
}

// Anzeigenamen für Druckzettel & Admin (Spiegel der Client-Labels)
const PATTERN_LABELS = { glatt: 'Glatt', rippen: 'Rippen', wellen: 'Wellen', zickzack: 'Zickzack', querwellen: 'Querwellen', lamellen: 'Lamellen', gehaemmert: 'Gehämmert', skelett: 'Voronoi', koralle: 'Fjordwelle' };
const PRESET_LABELS = { flasche: 'Flasche', kugel: 'Kugel', tropfen: 'Tropfen', zylinder: 'Zylinder', kurve: 'Kurve', kelch: 'Kelch', schale: 'Schale', tulpe: 'Tulpe', eigene: 'Eigene Form' };
const FONT_LABELS = { helvetiker: 'Modern', optimer: 'Soft', gentilis: 'Fein', droid_sans: 'Kräftig', droid_serif: 'Klassisch', marcellus: 'Edel', greatvibes: 'Kalligrafie' };
const TEXT_STYLE_LABELS = { gestanzt: 'Gestanzt', gepraegt: 'Geprägt', gehaemmert: 'Gehämmert', kissen: 'Kissen', farbe: 'Farbschrift' };
const FLOW_LABELS = { spirale: 'Spirale', gegen: 'Gegenläufig', fluss: 'Wellenfluss', zick: 'Zickzack' };
function colorByRef(id, name) {
  const cols = settings.colors || [];
  return (id && cols.find((c) => c.id === id)) || (name && cols.find((c) => c.name === name)) || null;
}
// Farbwerte aus der Bestellung (config.colorHex kommt vom Kunden) nur als echte Hex-Farbe in style-Attribute lassen
const safeHex = (h) => (/^#[0-9a-f]{3,8}$/i.test(String(h || '')) ? h : '#cccccc');

// ---------------------------------------------------------------------------
// Belege im formsam-Look (Rechnung, Gutschrift, Druckzettel): gemeinsamer Kopf (Wort-Bild-Marke + Absender),
// Fußzeile und Druck-CSS (A4, @page-Rand 14 mm). Schriften kommen vom eigenen Server (/fonts), sonst Georgia bzw.
// system-ui — keine externen Ressourcen. Rechnung und Gutschrift sind statische Dateien in orders/<ID>/ und werden
// nach dem Ausstellen nie neu geschrieben (ältere Belege behalten ihr altes Aussehen).
// ---------------------------------------------------------------------------
const BRAND = 'formsam';
const TZ = 'Europe/Berlin';
/** Datum in deutscher Zeit („27.9.2026“) — Belege zeigen das Datum, an dem sie in Deutschland ausgestellt wurden */
const dateDE = (iso) => new Date(iso || Date.now()).toLocaleDateString('de-DE', { timeZone: TZ });
/**
 * Wort-Bild-Marke aus public/img/brand/formsam-logo.svg (Vektor aus Julians Entwurf: Terrakotta-Zeichen + Schriftzug in Tinte,
 * fill-rule evenodd) — einmal beim Start gelesen und als Inline-SVG eingebettet; fehlt die Datei, steht die Wortmarke als Text.
 */
const LOGO_SVG = (() => {
  try {
    const raw = readFileSync(path.join(PUBLIC, 'img', 'brand', 'formsam-logo.svg'), 'utf8');
    const vb = raw.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    const paths = [...raw.matchAll(/<path\b[^>]*\/>/g)].map((m) => m[0]);
    return vb && paths.length ? { w: Number(vb[1]), h: Number(vb[2]), paths: paths.join('') } : null;
  } catch { return null; }
})();
function logoHTML(height = 34) {
  if (!LOGO_SVG) return `<span class="wortmarke">${BRAND}</span>`;
  const w = Math.round((LOGO_SVG.w / LOGO_SVG.h) * height * 10) / 10;
  return `<svg class="logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LOGO_SVG.w} ${LOGO_SVG.h}" width="${w}" height="${height}" role="img" aria-label="${BRAND}"><title>${BRAND}</title>${LOGO_SVG.paths}</svg>`;
}
/** Öffentlicher Host für Fußzeilen: aus mail.publicUrl (wenn gesetzt), sonst die Hauptadresse (www.formsam.com → formsam.com) */
function publicHost() {
  const u = String(settings.mail?.publicUrl || '').trim();
  try { if (/^https?:\/\//i.test(u)) return new URL(u).host.replace(/^www\./, ''); } catch { /* ungültig → Standard */ }
  return new URL(HAUPTADRESSE).host.replace(/^www\./, '');
}
/** „00000 Musterstadt“ + Land (nur außerhalb Deutschlands) */
function companyOrt(co) {
  const land = String(co.country || '').trim();
  return [[co.zip, co.city].filter(Boolean).join(' '), land && land !== 'Deutschland' ? land : ''].filter(Boolean).join(', ');
}
/** Text maskiert, Leerzeichen geschützt (Telefonnummer, IBAN) — bricht nie mitten in der Nummer um */
const nbspAlle = (v) => esc(v).replace(/ /g, '&nbsp;');
/**
 * Geschützte Leerzeichen zwischen Zahl und Einheit („150&nbsp;mm“, „19&nbsp;%“, „14&nbsp;Tagen“, „50&nbsp;°C“) in fertig maskiertem
 * Beleg-Text — nur neue Belege; der Satz und der Browser-Druck trennen Zahl und Einheit dann nicht mehr
 */
const einheitNbsp = (html) => String(html).replace(/(\d) (?=(?:mm|cm|%|€|°C|Watt|W|Stück|Werktag(?:en?)?|Tag(?:en?)?|Wochen?|Monat(?:en?)?)(?![\p{L}\d]))/gu, '$1&nbsp;');
/** Absenderblock rechts im Kopf (zweispaltig, damit der Kopf flach bleibt): Marke, Inhaber (voller Name), Anschrift | Kontakt, Steuernummer/USt-IdNr. */
function belegAbsender(co) {
  const adresse = [`<b>${esc(co.name || BRAND)}</b>`, esc(co.owner), esc(co.street), esc(companyOrt(co))].filter(Boolean);
  const kontakt = [
    co.email ? esc(co.email) : '', co.phone ? `Tel.&nbsp;${nbspAlle(co.phone)}` : '',
    co.steuerNr ? `Steuernummer ${esc(co.steuerNr)}` : '', co.ustId ? `USt-IdNr. ${esc(co.ustId)}` : '',
  ].filter(Boolean);
  return `<div class="absender"><div>${adresse.join('<br>')}</div>${kontakt.length ? `<div class="kontakt">${kontakt.join('<br>')}</div>` : ''}</div>`;
}
/** Rücksendezeile über der Empfängeranschrift (klein) */
const belegRuecksende = (co) => [co.name || BRAND, co.owner, co.street, companyOrt(co)].map((x) => String(x || '').trim()).filter(Boolean).map(esc).join(' · ');
/** Fußzeile: formsam · Inhaber · Anschrift · E-Mail · Web-Adresse */
function belegFuss(co) {
  const parts = [co.name || BRAND, co.owner, [co.street, companyOrt(co)].filter(Boolean).join(', '), co.email, publicHost()];
  return `<footer class="fuss">${parts.map((x) => String(x || '').trim()).filter(Boolean).map(esc).join(' · ')}</footer>`;
}
// Neue Belege: Positionstabelle mit <thead> (wiederholt sich im Druck/PDF auf Folgeseiten), Beträge rechtsbündig (.pos .r). Auf dem
// Handy (≤ 640 px, nur Bildschirm) stehen die Positionen als Karten — Bezeichnung, darunter „Menge × Einzelpreis · Rabatt · Summe“,
// nichts ragt über den Rand; den „@media screen“-Block übergeht der PDF-Satz (er setzt für den Druck)
const BELEG_CSS = `
    @font-face{font-family:'Fraunces';src:url(/fonts/fraunces-latin.woff2) format('woff2');font-weight:400 700;font-display:swap}
    @font-face{font-family:'Inter';src:url(/fonts/inter-latin.woff2) format('woff2');font-weight:100 900;font-display:swap}
    @page{size:A4;margin:14mm}
    *{box-sizing:border-box}
    html{background:#f4efe7}
    body{margin:0;padding:22px 16px 40px;font-family:Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#211d18;font-size:13px;line-height:1.45;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .blatt{background:#fff;max-width:210mm;margin:0 auto;padding:15mm 15mm 11mm;border-radius:4px;box-shadow:0 1px 3px rgba(33,29,24,.08),0 14px 36px rgba(33,29,24,.08)}
    .leiste{max-width:210mm;margin:0 auto 14px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
    .leiste button{font:inherit;font-weight:600;padding:10px 22px;border-radius:999px;border:none;background:#211d18;color:#f4efe7;cursor:pointer}
    .leiste a{color:#9e4f2c}#pdf-hinweis{color:#6b6257}
    .kopf{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;padding-bottom:12px;border-bottom:1px solid #e6ddd0}
    .logo{display:block;height:34px;width:auto;margin-top:2px}
    .wortmarke{font-family:Fraunces,Georgia,serif;font-size:30px;line-height:1}
    .absender{display:flex;gap:22px;font-size:11px;line-height:1.5;color:#4a433b}
    .absender b{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:12.5px;color:#211d18}
    .absender .kontakt{padding-top:1px}
    .anschrift{display:flex;justify-content:space-between;align-items:flex-start;gap:28px;margin:18px 0 14px}
    .empfaenger{min-width:0;font-size:13px}
    .ruecksende{font-size:9px;color:#6b6257;border-bottom:1px solid #e6ddd0;padding-bottom:2px;margin-bottom:7px}
    table.meta{border-collapse:collapse;font-size:12px}
    .meta th{text-align:left;font-weight:400;color:#6b6257;padding:1px 16px 1px 0;white-space:nowrap;vertical-align:top}
    .meta td{text-align:right;padding:1px 0;font-weight:600;white-space:nowrap}
    .meta td small{display:block;font-weight:400;color:#6b6257;font-size:10px}
    h1{font-family:Fraunces,Georgia,serif;font-weight:500;font-size:24px;line-height:1.15;margin:0;letter-spacing:-.01em}
    .muted{color:#6b6257}
    table.pos{width:100%;border-collapse:collapse;margin:10px 0 4px}
    .pos th,.pos td{padding:4px 7px;border-bottom:1px solid #e6ddd0;text-align:left;vertical-align:top;line-height:1.38}
    .pos th{font-size:9.5px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;color:#6b6257;border-bottom:1.5px solid #211d18}
    .pos td{font-size:12px}
    .pos td small{font-size:10.5px}
    .r{text-align:right;white-space:nowrap}
    .pos .r{text-align:right}
    table.summen{width:100%;max-width:470px;margin:0 0 0 auto;border-collapse:collapse}
    .summen td{padding:2px 7px;font-size:12.5px}
    .summen .grand td{font-weight:700;font-size:14.5px;border-top:1.5px solid #211d18;padding-top:6px}
    .summen .fein td{font-size:11px;color:#6b6257;padding-top:1px;padding-bottom:1px}
    .summen .zahl td{font-weight:700;border-top:1px solid #e6ddd0;padding-top:5px}
    .steuer{margin:10px 0 0;font-size:11.5px;color:#4a433b}
    .zahlung{margin-top:10px;padding:9px 14px;background:#f4efe7;border-left:3px solid #c86f4a;border-radius:0 8px 8px 0;font-size:12px}
    .zahlung table{border-collapse:collapse;margin-top:4px}
    .zahlung th{font-weight:400;color:#6b6257;text-align:left;padding:0 12px 0 0;white-space:nowrap}
    .zahlung td{font-weight:600;padding:0 28px 0 0}
    .dank{margin:12px 0 0;font-size:12.5px}
    .akzent{color:#9e4f2c}
    .nm{text-transform:none;letter-spacing:0}
    .klein{font-size:10px;line-height:1.4;color:#6b6257;margin:6px 0 0}
    .fuss{margin-top:14px;padding-top:6px;border-top:1px solid #e6ddd0;font-size:9.5px;color:#6b6257;text-align:center}
    @media print{html{background:none}body{padding:0;font-size:12px}.blatt{max-width:none;padding:0;box-shadow:none;border-radius:0}.leiste{display:none}
      h1{font-size:22px}.empfaenger{font-size:12.5px}.pos td{font-size:11.5px}.pos td small{font-size:10px}.summen td{font-size:12px}.summen .grand td{font-size:14px}.dank{font-size:12px}}
    @media (max-width:640px){.blatt{padding:18px}.kopf,.anschrift,.absender{flex-direction:column}.absender{gap:6px}.zahlung tr{display:flex;flex-wrap:wrap}}
    @media screen and (max-width:640px){.posten thead{display:none}.posten,.posten tbody{display:block}
      .posten tr{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;padding:7px 0;border-bottom:1px solid #e6ddd0}
      .posten td{padding:0;border:0}.posten .nr{flex:0 0 1.2em}.posten .art{flex:1 1 calc(100% - 1.2em - 11px);min-width:0;overflow-wrap:anywhere}
      .posten .menge{margin-left:calc(1.2em + 10px)}.posten .menge::after{content:' ×'}.posten .rabatt::before{content:'Rabatt '}.posten .leer{display:none}
      .posten .summe{margin-left:auto;font-weight:600}}`;
/**
 * Komplettes Beleg-Dokument: Knopfleiste (nur Bildschirm) + Blatt mit Kopf, Inhalt und Fußzeile.
 * pdf = Datei der PDF-Fassung (rechnung.pdf …): Leiste „Drucken“ + „PDF herunterladen“ — den Zugriffsschlüssel (?k=…) nimmt
 * der Link aus der Adresse der Seite, in der gespeicherten Datei steht er nie; dl=1 → die Route schickt die Datei als Download.
 * Leitet die Route mangels PDF hierher zurück (?pdf=0), steht statt des Links ein Hinweis aufs Drucken
 */
function belegSeite({ title, co, body, css = '', leiste = '<button type="button" onclick="print()">Drucken / als PDF speichern</button>', logoHeight = 34, pdf = '' }) {
  if (pdf) {
    leiste = `<button type="button" onclick="print()">Drucken</button> <a id="pdf-link" href="${esc(pdf)}">PDF herunterladen</a>`
      + '<span id="pdf-hinweis" hidden>Für diesen Beleg gibt es keine PDF-Datei – über „Drucken“ kannst du ihn als PDF speichern.</span>'
      + '<script>(function(){var a=document.getElementById(\'pdf-link\'),q=new URLSearchParams(location.search);'
      + 'if(q.get(\'pdf\')===\'0\'){a.hidden=true;document.getElementById(\'pdf-hinweis\').hidden=false;return}'
      + 'q.delete(\'pdf\');q.set(\'dl\',\'1\');a.search=\'?\'+q})()</script>';
  }
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
  <style>${BELEG_CSS}${css}</style></head><body>
  <div class="leiste noprint">${leiste}</div>
  <main class="blatt">
  <header class="kopf"><div class="marke">${logoHTML(logoHeight)}</div>${belegAbsender(co)}</header>
  ${body}
  ${belegFuss(co)}
  </main>
  </body></html>`;
}
/** Brutto → { netto, ust } bei 19 % Umsatzsteuer, auf Cent gerundet — netto + ust ergibt exakt den Bruttobetrag */
function ustAus(brutto, satz = 19) {
  const c = Math.round((Number(brutto) || 0) * 100);
  const n = Math.round(c / (1 + satz / 100));
  return { netto: n / 100, ust: (c - n) / 100 };
}
/**
 * Leistungszeitpunkt als Kalendermonat (§ 31 Abs. 4 UStDV): Rechnungsdatum + längste Lieferzeit der Bestellung (bestellLieferzeitText)
 * („5–8 Werktage“ → 8 Werktage Mo–Fr, „2 Wochen“, „10 Tage“) → „Oktober 2026“. Ohne Zahl: Monat des Rechnungsdatums.
 */
function lieferMonat(fromIso, lieferzeit) {
  const d = new Date(fromIso || Date.now());
  const lz = String(lieferzeit || '');
  const nums = lz.match(/\d+/g);
  const n = nums ? Math.max(...nums.map(Number)) : 0;
  if (n > 0 && n <= 366) {
    if (/woche/i.test(lz)) d.setUTCDate(d.getUTCDate() + n * 7);
    else if (/werktag|arbeitstag/i.test(lz)) {
      for (let k = n; k > 0;) { d.setUTCDate(d.getUTCDate() + 1); const wd = d.getUTCDay(); if (wd !== 0 && wd !== 6) k--; }
    } else d.setUTCDate(d.getUTCDate() + n);
  }
  return d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric', timeZone: TZ });
}

// ---------------------------------------------------------------------------
// Druckzettel (A4, schwarz/weiß-tauglich) — GET /admin/druckzettel/<ID> mit Kopf x-admin-key
// ---------------------------------------------------------------------------
function druckzettelHTML(order) {
  const cu = order.customer || {};
  const dt = (iso) => (iso ? new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ }) : '—');
  const rows = order.lines.map((l, i) => {
    const c = l.config || {};
    const lampe = l.product === 'lampe';   // Lampenschirm: Farbe an der Position bzw. in config.farbe, eigene Regler, nie eine Gravur
    const body = colorByRef(lampe ? c.farbe : c.color, l.colorName);
    const bodyHex = safeHex(body?.hex || c.colorHex || '#ffffff');
    const bodyName = l.colorName || body?.name || '—';
    const finish = { matt: 'matt', glanz: 'glänzend', metall: 'metallic' }[body?.finish || c.colorFinish] || '';
    const hasText = !!String(c.text || '').trim();
    const txtCol = c.textStyle === 'farbe' ? colorByRef(c.textColor, l.textColorName) : null;
    const dez = (v) => String(v ?? '').replace('.', ',');   // Zahlen wie im Admin: „0,9 mm“ (der Druckzettel ist kein Beleg)
    const flow = (c.twist && c.pattern !== 'glatt' && c.pattern !== 'querwellen') ? ` · Verlauf ${FLOW_LABELS[c.flow] || 'Spirale'} ${dez(c.twist)}` : '';
    const gravur = hasText
      ? `<b>„${esc(c.text)}“</b><br>${esc(TEXT_STYLE_LABELS[c.textStyle] || c.textStyle || 'Gestanzt')} · Schrift ${esc(FONT_LABELS[c.font] || c.font || 'Modern')} · ${esc(dez(c.textSize))} mm`
        + (c.textStyle === 'farbe' ? `<br><span class="sw" style="background:${esc(safeHex(txtCol?.hex || '#000'))}"></span> Schriftfarbe ${esc(txtCol?.name || l.textColorName || c.textColor || '?')} (2. Filament)` : '')
      : `<span class="muted">${lampe ? '—' : 'keine'}</span>`;
    const form = lampe ? `<b>${esc(lampenTitel(c).split(' · ')[0])}</b>` : `<b>${produktName(l)} „${esc(PRESET_LABELS[c.preset] || c.preset || '')}“</b>${l.saucer ? '<br>+ Untersetzer' : ''}`;
    const muster = lampe ? [LAMPEN_OBERFLAECHEN[c.oberflaeche]?.name || c.oberflaeche || '', ...lampenDetails(c)].filter(Boolean).map(esc).join(' · ') + `<br>${esc(lampenMasse(c))}`
      : `${esc(PATTERN_LABELS[c.pattern] || c.pattern || '')}${c.pattern && c.pattern !== 'glatt' ? ` · ${esc(dez(c.depth))} mm` : ''}${esc(flow)}${c.rim && c.rim !== 'glatt' && RIM_LABELS[c.rim] ? ` · ${esc(RIM_LABELS[c.rim])}` : ''}<br>Höhe ${esc(c.height)} mm${c.width && c.width !== 1 ? ` · Breite ${Math.round(c.width * 100)} %` : ''}${c.pattern === 'skelett' ? '<br><small>Voronoi: Brücken und Stützen im Slicer prüfen</small>' : ''}`;
    const file = l.stlFile ? `${esc(l.stlFile)}${/\.3mf$/i.test(l.stlFile) ? ' <small>(3MF, 2 Filamente)</small>' : ''}` : '—';
    const pr = l.print || { status: 'offen' };
    return `<tr>
      <td class="c"><span class="box ${pr.status === 'fertig' ? 'x' : ''}"></span></td>
      <td class="c big">${l.qty}×</td>
      <td>${form}
        <br><small>Pos. ${i + 1}${l.code ? ` · Code ${esc(l.code)}` : ''}</small></td>
      <td>${muster}</td>
      <td><span class="sw" style="background:${esc(bodyHex)}"></span> ${esc(bodyName)}${finish ? `<br><small>${finish}</small>` : ''}</td>
      <td>${gravur}</td>
      <td class="file">${file}</td>
      <td class="note"></td>
    </tr>`;
  }).join('');
  const pay = order.payment === 'paypal' ? `PayPal${order.paypalOrderId ? ` (${esc(order.paypalOrderId)})` : ''}` : 'Vorkasse';
  const payState = order.paymentStatus === 'bezahlt' ? `bezahlt${order.paidAt ? ' am ' + dt(order.paidAt) : ''}` : paypalPrueft(order) ? 'OFFEN – PayPal prüft noch, nicht drucken' : 'OFFEN';
  const pieces = order.lines.reduce((s, l) => s + (l.qty || 0), 0);
  const css = `
    @page{size:A4;margin:12mm}
    .blatt{font-size:12.5px;line-height:1.4}
    .zettel-kopf{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin:14px 0 10px;padding-bottom:8px;border-bottom:2px solid #211d18}
    .zettel-kopf h1{font-family:Inter,system-ui,sans-serif;font-weight:700;font-size:28px;letter-spacing:.02em}
    .zettel-kopf .etikett{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#6b6257}
    .zmeta{display:grid;grid-template-columns:1fr 1fr;gap:10px 24px;margin:10px 0 14px}
    .zmeta b{display:block;font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:#555;margin-bottom:2px}
    table.zettel{width:100%;border-collapse:collapse;margin:8px 0}
    .zettel th,.zettel td{border:1px solid #333;padding:6px 7px;text-align:left;vertical-align:top}
    .zettel th{font-size:10px;text-transform:uppercase;letter-spacing:.05em;background:#eee}
    td.c{text-align:center} td.big{font-size:18px;font-weight:700;white-space:nowrap}
    td.file{font-family:ui-monospace,monospace;font-size:11px;word-break:break-all;max-width:120px}
    td.note{min-width:70px}
    .box{display:inline-block;width:16px;height:16px;border:2px solid #111;border-radius:3px;vertical-align:middle;position:relative}
    .box.x::after{content:'✓';position:absolute;left:1px;top:-4px;font-size:15px;font-weight:700}
    .sw{display:inline-block;width:14px;height:14px;border:1px solid #333;border-radius:3px;vertical-align:-2px;margin-right:3px}
    .notes{border:1px solid #333;border-radius:6px;min-height:70px;padding:6px 8px;margin-top:10px}
    .notes b{font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:#555}
    .zfoot{display:flex;justify-content:space-between;gap:16px;border-top:1px solid #333;margin-top:12px;padding-top:6px;font-size:11.5px}
    .absender{font-size:10px}`;
  const body = `
  <div class="zettel-kopf">
    <div><div class="etikett"><span class="nm">${BRAND}</span> · Druckzettel</div><h1>${esc(order.orderId)}</h1></div>
    <div style="text-align:right">Bestellt am<br><b>${dt(order.createdAt)}</b>${order.invoiceNo ? `<br><small>Rechnung ${esc(order.invoiceNo)}</small>` : ''}</div>
  </div>
  <div class="zmeta">
    <div><b>Kunde &amp; Lieferadresse</b>${esc(cu.name)}<br>${esc(cu.street)}<br>${esc(cu.zip)} ${esc(cu.city)}<br><span class="muted">${esc(cu.email)}</span></div>
    <div><b>Auftrag</b>${order.lines.length} Position(en) · ${pieces} Stück${cu.note ? `<br><b style="margin-top:6px">Kundenhinweis</b>${esc(cu.note)}` : ''}${order.adminNote ? `<br><b style="margin-top:6px">Interne Notiz</b>${esc(order.adminNote)}` : ''}</div>
  </div>
  <table class="zettel"><tr><th>gedruckt</th><th>Menge</th><th>Produkt / Form</th><th>Muster · Maße</th><th>Farbe</th><th>Gravur</th><th>Datei</th><th>Notiz</th></tr>${rows}</table>
  <div class="notes"><b>Notizen</b></div>
  <div class="zfoot">
    <span>Status: <b>${esc(STATUS_LABELS[order.status] || order.status)}</b></span>
    <span>Zahlung: ${pay} · <b>${payState}</b></span>
    <span>Gesamt: <b>${order.total != null ? money(order.total) : '—'}</b></span>
  </div>`;
  return belegSeite({
    title: `Druckzettel ${order.orderId} · ${BRAND}`, co: settings.company || {}, body, css, logoHeight: 26,
    leiste: '<button type="button" onclick="print()">Druckzettel drucken</button> <a href="/admin">← zurück zum Admin</a>',
  });
}

// ---------------------------------------------------------------------------
// Rechnung (HTML, druckbar → PDF über Browser-Druck; ein typischer Auftrag passt auf eine A4-Seite)
//   Pflichtangaben: voller Name + Anschrift des Unternehmers und der Kundschaft, Rechnungsnummer, Ausstellungsdatum,
//   Menge/Art, Entgelt; Kleinunternehmer: Hinweis auf § 19 UStG (§ 34a UStDV); sonst Netto/USt/Brutto,
//   Leistungszeitpunkt als Kalendermonat und Steuernummer bzw. USt-IdNr. (Hinweis im Admin, wenn beides fehlt).
//   Rechenwerte (Zeilen, Summen) kommen unverändert aus der Bestellung.
// ---------------------------------------------------------------------------
/**
 * Steuerstatus einer Rechnung (order.steuer = { kleinunternehmer, satz }) — wird beim Ausstellen der Rechnung an der Bestellung
 * gespeichert; Gutschrift und Stornorechnung folgen ihm statt der Einstellung am Ausstellungstag (sonst „berichtigte“ ein Storno
 * nach einem Wechsel der Betriebsart Umsatzsteuer, die nie ausgewiesen war, oder ließe ausgewiesene stehen).
 */
const STEUERSATZ = 19;
const steuerJetzt = () => ({ kleinunternehmer: !!settings.company?.kleinunternehmer, satz: STEUERSATZ });
/**
 * Steuerstatus der Rechnung einer Bestellung → { kleinunternehmer, satz }. Bestellungen von vor dem Feld: aus der ausgestellten
 * rechnung.html abgeleitet (§ 19-Hinweis → Kleinunternehmer, „Umsatzsteuer 19 %“/„USt (19 %)“ → Regelbesteuerung), sonst die
 * aktuelle Einstellung mit Warnung im Protokoll. Das Ergebnis bleibt an der Bestellung (order.steuer mit quelle), damit spätere
 * Belege dieselbe Grundlage haben. Belege selbst werden nie geändert.
 */
function steuerDerRechnung(order) {
  const s0 = order?.steuer;
  if (s0 && typeof s0.kleinunternehmer === 'boolean') return { kleinunternehmer: s0.kleinunternehmer, satz: Number(s0.satz) > 0 ? Number(s0.satz) : STEUERSATZ };
  let text = '';
  try { text = readFileSync(path.join(ORDERS, order.orderId, 'rechnung.html'), 'utf8').replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' '); } catch { /* keine Rechnung */ }
  const satz = /(?:Umsatzsteuer|USt\.?)\s*\(?\s*(\d{1,2}(?:[.,]\d+)?)\s*%/.exec(text) || /(\d{1,2}(?:[.,]\d+)?)\s*%\s*(?:Umsatzsteuer|USt)/.exec(text);
  let st;
  if (/§\s*19\b.{0,40}?UStG/.test(text)) st = { kleinunternehmer: true, satz: STEUERSATZ, quelle: 'rechnung.html' };
  else if (satz) st = { kleinunternehmer: false, satz: Number(satz[1].replace(',', '.')) || STEUERSATZ, quelle: 'rechnung.html' };
  else {
    st = { ...steuerJetzt(), quelle: 'einstellung' };
    console.warn(`⚠️  ${order.orderId}: Steuerstatus der Rechnung ${order.invoiceNo || '(ohne Nummer)'} nicht feststellbar – aktuelle Einstellung (${st.kleinunternehmer ? 'Kleinunternehmer' : `USt ${st.satz} %`}) verwendet`);
  }
  order.steuer = st;
  return { kleinunternehmer: st.kleinunternehmer, satz: st.satz };
}
/**
 * Guthaben-Anrechnung einer Bestellung → { code, off, gutschriftNo } oder null (normaler Rabattcode / kein Gutschein).
 * Neue Bestellungen tragen coupon.guthaben; ältere werden über den Gutschein in den Einstellungen erkannt. Die Gutschrift-Nummer
 * steht in der Notiz des Gutscheins („Gutschrift GS-2026-0002 zu FS-…“).
 */
function guthabenDerBestellung(order) {
  const c = order?.coupon;
  if (!c || !(Number(c.off) > 0)) return null;
  const gc = couponByCode(c.code);
  if (c.guthaben !== true && !isGuthaben(gc)) return null;
  return { code: String(c.code || ''), off: euro(c.off), gutschriftNo: /\bGutschrift\s+(\S+)/.exec(String(gc?.note || ''))?.[1] || '' };
}
function invoiceHTML(order) {
  const co = settings.company || {};
  // Steuerstatus beim Ausstellen (handleComplete speichert ihn an der Bestellung — Gutschrift/Storno folgen ihm später)
  const st = order.steuer && typeof order.steuer.kleinunternehmer === 'boolean' ? order.steuer : steuerJetzt();
  const ku = !!st.kleinunternehmer, satz = Number(st.satz) || STEUERSATZ;
  const vorkasse = order.payment !== 'paypal';
  const ausgestellt = order.completedAt || order.invoiceAt || order.createdAt;
  // Hinweiszeile je Position: Aktion „Normalpreis 24,90 € · Aktion −16 % (Name)“ (Einzelpreis = reduzierter Preis, nur bei aktionProzent > 0)
  // und Aufpreise „inkl. Aufpreise: …“ (aus l.parts; ältere Bestellungen ohne parts zeigen keine) — Untersetzer/Größe stecken wie bisher im Einzelpreis
  const rows = order.lines.map((l, i) => {
    const note = [aktionText(l, settings), surchargeText(l, settings)].filter(Boolean).join(' · ');
    return `
    <tr><td class="muted nr">${i + 1}</td><td class="art">${einheitNbsp(esc(itemLabel(l, { mitAufpreis: false })))}${note ? `<br><small class="muted">${einheitNbsp(esc(note))}</small>` : ''}</td><td class="r menge">${l.qty}</td><td class="r einzel">${money(l.unit)}</td>
    <td class="r rabatt${l.off ? '' : ' leer'}">${l.off ? `−${l.off}&nbsp;%` : '—'}</td><td class="r summe">${money(l.line)}</td></tr>`;
  }).join('');
  // Ersparnis je betroffener Aktion („Aktion „Name“ −30 % auf Gehämmert: Ersparnis“) — informativ direkt unter der Zwischensumme,
  // als „in den Preisen enthalten“ gekennzeichnet (die Summen entstehen aus den reduzierten Zeilen; nach dem Gesamtbetrag läse
  // sie sich wie ein weiterer Abzug); ältere Bestellungen mit nur order.aktion: eine Zeile
  const aktionRow = aktionSummary(order, settings)
    .map((a) => `<tr class="fein"><td>${einheitNbsp(esc(a.label))} <small>(in den Preisen enthalten)</small></td><td class="r">${esc(a.value)}</td></tr>`).join('');
  // Set-Rabatte (Admin → Startseite → Sets) mindern den Warenwert wie ein Abzug — je Set eine Zeile vor dem Gutschein
  const setRows = setRabattZeilen(order).map((z) => `<tr><td>${einheitNbsp(esc(z.label))}</td><td class="r">−${money(z.off)}</td></tr>`).join('');
  // Guthaben (Gutschrift aus einer Reklamation) ist eine Anrechnung, kein Rabatt: Die Gutschrift hat das Entgelt der ersten
  // Rechnung (samt USt) schon gemindert — hier zählt es als Zahlung. Entgelt und USt beziehen sich deshalb auf den Betrag vor
  // dem Guthaben, danach „abzüglich Guthaben“ und „Zu zahlen“ (= order.total). Ältere Bestellungen ohne Kennzeichen: über den Code.
  const guth = guthabenDerBestellung(order);
  const entgelt = guth ? Math.round((order.total + guth.off) * 100) / 100 : order.total;
  const ust = ku ? null : ustAus(entgelt, satz);
  const ustRows = ust
    ? `<tr class="fein"><td>darin Nettobetrag</td><td class="r">${money(ust.netto)}</td></tr><tr class="fein"><td>darin Umsatzsteuer ${satz}&nbsp;%</td><td class="r">${money(ust.ust)}</td></tr>` : '';
  const guthRows = guth
    ? `<tr><td>abzüglich Guthaben „${esc(guth.code)}“${guth.gutschriftNo ? ` <small class="muted">(aus Gutschrift ${esc(guth.gutschriftNo)})</small>` : ''}</td><td class="r">−${money(guth.off)}</td></tr>
    <tr class="zahl"><td>Zu zahlen</td><td class="r">${money(order.total)}</td></tr>` : '';
  // § 34a UStDV (seit 2025): Hinweis, dass die Steuerbefreiung für Kleinunternehmer nach § 19 Abs. 1 UStG gilt
  const steuerNote = (ku
    ? 'Steuerbefreiung für Kleinunternehmer nach §&nbsp;19 Abs.&nbsp;1 UStG – es wird keine Umsatzsteuer berechnet.'
    : `Alle Beträge in Euro inklusive ${satz}&nbsp;% Umsatzsteuer.`) +
    (guth ? ' Dein Guthaben wird wie eine Zahlung angerechnet: Es mindert weder den Gesamtbetrag noch die Versandkostenfreiheit.' : '');
  const bank = [['Kontoinhaber', co.owner || co.name], ['IBAN', co.iban], ['BIC', co.bic], ['Bank', co.bank], ['Verwendungszweck', order.orderId], ['Betrag', money(order.total)]]
    .filter(([, v]) => String(v || '').trim());
  const bankRows = [];
  for (let i = 0; i < bank.length; i += 2) bankRows.push(bank.slice(i, i + 2));
  // Zahlungshinweis nach dem Zahlungsstand: nichts zu zahlen (Gutschein/Guthaben deckt alles) · schon bezahlt · Überweisung
  const payNote = !(order.total > 0)
    ? `Nichts zu zahlen – der Betrag ist durch ${guth ? `dein Guthaben „${esc(guth.code)}“` : `den Gutschein „${esc(order.coupon?.code || '')}“`} beglichen. Danke!`
    : paypalPrueft(order)
      // PayPal prüft den Einzug noch (PENDING): keine Überweisungsaufforderung, kein „bezahlt“ — die Rechnung bleibt so (GoBD)
      ? `Zahlung per PayPal${guth ? ` (${money(order.total)}, der Rest über dein Guthaben)` : ''} – PayPal prüft deine Zahlung noch; sobald sie bestätigt ist, beginnen wir mit dem Druck. Eine Überweisung ist nicht nötig.`
    : !vorkasse
      ? `Bezahlt per PayPal am ${esc(dateDE(order.paidAt || order.createdAt))}${guth ? ` (${money(order.total)}, der Rest über dein Guthaben)` : ''} – danke!`
      : order.paymentStatus === 'bezahlt'
        ? `Bezahlt per Überweisung${order.paidAt ? ` am ${esc(dateDE(order.paidAt))}` : ''}${guth ? ` (${money(order.total)}, der Rest über dein Guthaben)` : ''} – danke!`
        : `Bitte überweise ${guth ? 'den zu zahlenden Betrag' : 'den Gesamtbetrag'} innerhalb von ${ZAHLUNGSFRIST_TAGE}&nbsp;Tagen mit deiner Bestellnummer als Verwendungszweck:
       <table>${bankRows.map((row) => `<tr>${row.map(([k, v]) => `<th>${esc(k)}</th><td>${k === 'IBAN' ? nbspAlle(v) : esc(v)}</td>`).join('')}</tr>`).join('')}</table>`;
  // Leistungszeitpunkt (§ 14 Abs. 4 Nr. 6 UStG, Kalendermonat genügt nach § 31 Abs. 4 UStDV): schon versandt → Versanddatum,
  // sonst der voraussichtliche Liefermonat (Rechnungsdatum + Obergrenze der Lieferzeit der Bestellung, order.lieferzeit je nach Farbe)
  // — ausdrücklich als „voraussichtlich“
  const leistung = order.shippedAt
    ? `${esc(dateDE(order.shippedAt))}<small>(Versanddatum)</small>`
    : `voraussichtlich ${esc(lieferMonat(ausgestellt, bestellLieferzeitText(order, settings)))}<small>(Kalendermonat der Lieferung)</small>`;
  const meta = [
    ['Rechnungsnummer', esc(order.invoiceNo)],
    ['Rechnungsdatum', esc(dateDE(ausgestellt))],
    ['Bestellnummer', esc(order.orderId)],
    ...(ku ? [] : [['Leistungszeitpunkt', leistung]]),
  ];
  const cu = order.customer || {};
  const body = `
  <section class="anschrift">
    <div class="empfaenger"><div class="ruecksende">${belegRuecksende(co)}</div>
      <b>${esc(cu.name)}</b><br>${esc(cu.street)}<br>${esc(cu.zip)} ${esc(cu.city)}</div>
    <table class="meta">${meta.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>
  </section>
  <h1>Rechnung</h1>
  <table class="pos posten"><thead><tr><th class="nr">Pos.</th><th class="art">Artikel (individuell 3D-gedruckt)</th><th class="r menge">Menge</th><th class="r einzel">Einzelpreis</th><th class="r rabatt">Rabatt</th><th class="r summe">Summe</th></tr></thead><tbody>${rows}</tbody></table>
  <table class="summen">
    <tr><td>Zwischensumme</td><td class="r">${money(order.subtotal)}</td></tr>
    ${aktionRow}
    ${setRows}
    ${order.coupon && !guth ? `<tr><td>Gutschein „${esc(order.coupon.code)}“</td><td class="r">−${money(order.coupon.off)}</td></tr>` : ''}
    <tr><td>Versand</td><td class="r">${order.shipping === 0 ? 'kostenlos' : money(order.shipping)}</td></tr>
    <tr class="grand"><td>Gesamtbetrag</td><td class="r">${money(entgelt)}</td></tr>
    ${ustRows}
    ${guthRows}
  </table>
  <p class="steuer">${steuerNote}</p>
  <div class="zahlung">${payNote}</div>
  <p class="dank">Danke für deine Bestellung! <span class="akzent">Wir drucken jedes Stück einzeln für dich</span> – Schicht für Schicht.<br>Lieferzeit:&nbsp;${einheitNbsp(esc(bestellLieferzeitText(order, settings)))}. ${einheitNbsp(esc(fristBeginnKurz(order.payment)))}</p>
  <p class="klein">Produkthinweise: ${einheitNbsp(esc(produktHinweise(order.lines).join(' ')))}</p>`;
  return belegSeite({ title: `Rechnung ${order.invoiceNo} · ${BRAND}`, co, body, pdf: 'rechnung.pdf' });
}

// ---------------------------------------------------------------------------
// Gutschrift (HTML, druckbar) — orders/<ID>/gutschrift.html, entsteht beim Erledigen einer Reklamation
// mit Erstattung (Gutschein / Überweisung / PayPal). Aufbau wie die Rechnung, Bezug auf Rechnung & Bestellung.
// ---------------------------------------------------------------------------
/** IBAN nur mit den letzten vier Zeichen — das Dokument liegt unter einer erratbaren Adresse */
const maskIban = (iban) => { const c = String(iban || '').replace(/\s+/g, ''); return c.length >= 4 ? `${c.slice(0, 2)}•• •••• ${c.slice(-4)}` : ''; };
function creditNoteHTML(order) {
  const co = settings.company || {};
  const r = order.reklamation || {};
  const betrag = euro(r.betrag);
  // Steuer wie in der Rechnung, die die Gutschrift mindert (order.steuer) — nicht wie die Einstellung am Ausstellungstag
  const { kleinunternehmer: ku, satz } = order.invoiceNo ? steuerDerRechnung(order) : steuerJetzt();
  const ust = ku ? null : ustAus(betrag, satz);
  const vatNote = ku
    ? 'Steuerbefreiung für Kleinunternehmer nach §&nbsp;19 Abs.&nbsp;1 UStG – es wird keine Umsatzsteuer berechnet.'
    : `Im Gutschriftbetrag enthaltene USt (${satz}&nbsp;%): ${money(ust.ust)} (netto ${money(ust.netto)}).`;
  const how = {
    gutschein: `Gutschrift als Gutschein-Code <b>${esc(r.gutscheinCode || '')}</b> – einlösbar in der Kasse des Shops im Feld „Gutscheincode“, ohne Mindestbestellwert und auch während einer Aktion. Ist die Bestellung kleiner, bleibt der Rest auf dem Code.`,
    ueberweisung: `Erstattung per Überweisung${r.iban ? ` auf IBAN ${nbspAlle(maskIban(r.iban))}` : ''} innerhalb von 5&nbsp;Werktagen.`,
    paypal: `Erstattung über PayPal auf das Zahlungskonto der Bestellung${r.refundId ? ` (Referenz ${esc(r.refundId)})` : ''}.`,
  }[r.art] || esc(REKLA_ART[r.art] || '');
  const ref = order.invoiceNo ? `Rechnung ${esc(order.invoiceNo)} vom ${esc(dateDE(order.completedAt || order.createdAt))} · Bestellung ${esc(order.orderId)}` : `Bestellung ${esc(order.orderId)} vom ${esc(dateDE(order.createdAt))}`;
  const meta = [
    ['Gutschriftnummer', esc(r.gutschriftNo || '')],
    ['Datum', esc(dateDE(r.resolvedAt || r.updatedAt))],
    ...(order.invoiceNo ? [['zu Rechnung', esc(order.invoiceNo)]] : []),
    ['Bestellnummer', esc(order.orderId)],
  ];
  const cu = order.customer || {};
  const body = `
  <section class="anschrift">
    <div class="empfaenger"><div class="ruecksende">${belegRuecksende(co)}</div>
      <b>${esc(cu.name)}</b><br>${esc(cu.street)}<br>${esc(cu.zip)} ${esc(cu.city)}</div>
    <table class="meta">${meta.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>
  </section>
  <h1>Gutschrift <span class="muted" style="font-size:.62em">(Rechnungskorrektur)</span></h1>
  <table class="pos"><thead><tr><th>Position</th><th class="r">Betrag</th></tr></thead><tbody>
    <tr><td>Gutschrift zu ${ref}<br><small class="muted">Grund: ${esc(r.grund || '—')}</small></td><td class="r">${money(betrag)}</td></tr></tbody></table>
  <table class="summen">
    <tr class="grand"><td>Gutschriftbetrag</td><td class="r">${money(betrag)}</td></tr>
  </table>
  <p class="steuer">${vatNote}</p>
  <div class="zahlung"><b>Art der Erstattung:</b> ${how}</div>
  <p class="dank">Diese Gutschrift bezieht sich auf die oben genannte Rechnung bzw. Bestellung${order.invoiceNo ? ' und mindert deren Betrag entsprechend' : ''}. Bei Fragen antworte einfach auf unsere E-Mail.</p>`;
  return belegSeite({ title: `Gutschrift (Rechnungskorrektur) ${r.gutschriftNo || ''} · ${BRAND}`, co, body, pdf: 'gutschrift.pdf' });
}

// ---------------------------------------------------------------------------
// Stornorechnung (HTML, druckbar) — orders/<ID>/storno.html, entsteht, sobald eine Bestellung mit ausgestellter Rechnung
// storniert wird (die Rechnung gibt es schon ab dem Abschluss der Kasse, auch bei Vorkasse vor der Zahlung). Sie hebt die
// Rechnung auf: negativer Betrag, ohne Kleinunternehmerregelung mit negativer USt (sonst bliebe die ausgewiesene Steuer nach
// § 14c UStG geschuldet). Nummer aus dem Gutschrift-Nummernkreis, Datei wird nie überschrieben (GoBD). Wurde schon eine
// Gutschrift/Erstattung (Reklamation) ausgestellt, storniert der Beleg nur den Rest.
// ---------------------------------------------------------------------------
/** Beträge des Stornos → { entgelt, gutschrift, betrag, guth } (betrag = aufzuhebender Rest, positiv) */
function stornoBetraege(order) {
  const guth = guthabenDerBestellung(order);
  const entgelt = guth ? Math.round((euro(order.total) + guth.off) * 100) / 100 : euro(order.total);
  const r = order.reklamation;
  const gutschrift = r?.status === 'erledigt' && r.art !== 'nachdruck' && r.gutschriftNo ? euro(r.betrag) : 0;
  return { entgelt, gutschrift, betrag: Math.max(0, Math.round((entgelt - gutschrift) * 100) / 100), guth };
}
/**
 * Darf eine stornierte Bestellung wieder aufleben („Storno aufheben“)? → null oder Meldung (409). Nicht mehr, sobald eine
 * Stornorechnung existiert oder die Rechnung schon mit einer Gutschrift vollständig gutgeschrieben ist (die Rechnung ist
 * aufgehoben — ein neuer Vorgang braucht eine neue Bestellung), und nicht, wenn ihr Guthaben inzwischen anderweitig eingelöst ist
 * (sonst wäre es über seinen Wert eingelöst). Ohne Rechnung (nie abgeschlossene Kasse) oder bei einer Rechnung über 0,00 € (es gab
 * nichts aufzuheben, siehe stornoBeleg) bleibt das Aufheben als Korrekturweg erlaubt.
 */
function stornoAufhebenSperre(order) {
  if (order.storno?.nr) return `Zu dieser Bestellung gibt es die Stornorechnung ${order.storno.nr} – die Rechnung ${order.invoiceNo} ist damit aufgehoben, das Storno lässt sich nicht zurücknehmen. Für einen neuen Auftrag bitte eine neue Bestellung anlegen.`;
  const sb = stornoBetraege(order);
  if (order.invoiceNo && sb.gutschrift > 0 && sb.betrag <= 0) return `Die Rechnung ${order.invoiceNo} ist vollständig gutgeschrieben – das Storno lässt sich nicht zurücknehmen. Für einen neuen Auftrag bitte eine neue Bestellung anlegen.`;
  // Empfehlungsprogramm: eine nie abgeschlossene Kasse mit Partner-Rabatt lebt nicht mit Rabatt wieder auf, wenn die Freischaltung
  // inzwischen nicht mehr gilt (etwa der Abbruch beim Abschluss) — mit Rechnung war der Rabatt gewährt und bleibt
  if (order.coupon?.empfehlung === true && !order.invoiceNo && !partnerRabattGilt(order)) {
    return `Der Empfehlungscode „${order.coupon.code}“ dieser Kasse gilt inzwischen nicht mehr – das Storno lässt sich nicht zurücknehmen (sonst gälte der Rabatt wieder). Bitte eine neue Bestellung anlegen.`;
  }
  const gc = order.coupon ? couponByCode(order.coupon.code) : null;
  if (gc && isGuthaben(gc)) {
    const rest = couponRest(gc, { ohne: order.orderId });
    if (rest + 0.005 < euro(order.coupon.off)) return `Das Guthaben „${gc.code}“ dieser Bestellung ist inzwischen anderweitig eingelöst (frei: ${money(rest)}) – das Storno lässt sich nicht zurücknehmen. Bitte eine neue Bestellung anlegen.`;
  }
  // Gutschein mit Höchstzahl: das Storno hat die Einlösung freigegeben (z. B. eine Rechnung über 0,00 € ohne Stornorechnung) —
  // ist der Code seitdem anderweitig vergeben (feste Einlösungen und offene Kassen anderer Kundinnen), bleibt das Storno
  if (gc && !isGuthaben(gc) && gc.maxEinloesungen > 0
    && couponEinloesungen(gc, { ohne: order.orderId, email: order.customer?.email || '-' }) >= gc.maxEinloesungen) {
    return `Der Gutschein „${gc.code}“ dieser Bestellung ist inzwischen anderweitig eingelöst (höchstens ${gc.maxEinloesungen}-mal) – das Storno lässt sich nicht zurücknehmen. Bitte eine neue Bestellung anlegen.`;
  }
  return null;
}
/**
 * Höchstbetrag einer Gutschrift/Erstattung (Reklamation): bezahlter Betrag minus frühere Gutschriften. Bezahlt ist bei
 * „bezahlt“ der Rechnungsbetrag samt Guthaben-Anteil (Guthaben ist Geld der Kundschaft), sonst nur der Guthaben-Anteil;
 * per PayPal lässt sich höchstens zurückgeben, was per PayPal gezahlt wurde. Ohne Rechnung oder nach Storno: 0.
 */
function reklaMax(order, art) {
  if (!order?.invoiceNo || order.status === 'storniert' || order.storno?.nr) return 0;
  const { entgelt, gutschrift, guth } = stornoBetraege(order);
  const bezahlt = order.paymentStatus === 'bezahlt';
  let max = bezahlt ? entgelt : (guth?.off || 0);
  if (art === 'paypal') max = Math.min(max, bezahlt ? euro(order.total) : 0);
  return Math.max(0, Math.round((max - gutschrift) * 100) / 100);
}
function stornoHTML(order) {
  const co = settings.company || {};
  // Steuer wie in der aufgehobenen Rechnung (order.steuer); die berichtigte USt = USt der Rechnung − USt einer früheren Gutschrift,
  // damit Gutschrift und Storno zusammen genau die ausgewiesene Steuer aufheben (sonst 1 Cent Rundungsdifferenz möglich)
  const { kleinunternehmer: ku, satz } = steuerDerRechnung(order);
  const st = order.storno || {};
  const { entgelt, gutschrift, betrag, guth } = stornoBetraege(order);
  const ustBetrag = ku ? 0 : Math.round((ustAus(entgelt, satz).ust - (gutschrift ? ustAus(gutschrift, satz).ust : 0)) * 100) / 100;
  const ust = ku ? null : { ust: ustBetrag, netto: Math.round((betrag - ustBetrag) * 100) / 100 };
  const rechnungVom = dateDE(order.completedAt || order.createdAt);
  const r = order.reklamation || {};
  const meta = [
    ['Stornonummer', esc(st.nr || '')],
    ['Datum', esc(dateDE(st.at))],
    ['zu Rechnung', `${esc(order.invoiceNo)}<small>vom ${esc(rechnungVom)}</small>`],
    ['Bestellnummer', esc(order.orderId)],
  ];
  const ustRows = ust
    ? `<tr class="fein"><td>darin Nettobetrag</td><td class="r">−${money(ust.netto)}</td></tr><tr class="fein"><td>darin Umsatzsteuer ${satz}&nbsp;%</td><td class="r">−${money(ust.ust)}</td></tr>` : '';
  const vatNote = ku
    ? 'Steuerbefreiung für Kleinunternehmer nach §&nbsp;19 Abs.&nbsp;1 UStG – es wird keine Umsatzsteuer berechnet.'
    : `Die in Rechnung ${esc(order.invoiceNo)} ausgewiesene Umsatzsteuer wird in dieser Höhe berichtigt.`;
  const bezahlt = order.paymentStatus === 'bezahlt';
  // 0 € zu zahlen (Gutschein/Guthaben deckte alles): kein Geld zu erstatten, nur ein Guthaben wird wieder frei
  const zahlung = [
    !(order.total > 0) ? ''
      : bezahlt
        ? `Den bereits gezahlten Betrag${gutschrift ? ', soweit noch nicht erstattet,' : ''} erstatten wir dir ${order.payment === 'paypal' ? 'über PayPal' : 'per Überweisung'}.`
        : order.payment === 'paypal' && order.paypalOrderId
          ? 'Du musst nichts zahlen. Ist deine PayPal-Zahlung inzwischen abgeschlossen, erstatten wir sie dir über PayPal.'
          : 'Du musst nichts überweisen. Hast du schon überwiesen, erstatten wir dir den Betrag.',
    guth ? `Dein Guthaben „${esc(guth.code)}“ über ${money(guth.off)} steht dir wieder zur Verfügung.` : '',
  ].filter(Boolean).join(' ') || 'Es war nichts zu zahlen – es wird nichts erstattet.';
  const cu = order.customer || {};
  const body = `
  <section class="anschrift">
    <div class="empfaenger"><div class="ruecksende">${belegRuecksende(co)}</div>
      <b>${esc(cu.name)}</b><br>${esc(cu.street)}<br>${esc(cu.zip)} ${esc(cu.city)}</div>
    <table class="meta">${meta.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>
  </section>
  <h1>Stornorechnung</h1>
  <table class="pos"><thead><tr><th>Position</th><th class="r">Betrag</th></tr></thead><tbody>
    <tr><td>Stornierung der Rechnung ${esc(order.invoiceNo)} vom ${esc(rechnungVom)} · Bestellung ${esc(order.orderId)}<br><small class="muted">Die Bestellung wurde storniert.</small></td><td class="r">−${money(entgelt)}</td></tr>
    ${gutschrift ? `<tr><td>bereits gutgeschrieben mit Gutschrift ${esc(r.gutschriftNo)}</td><td class="r">${money(gutschrift)}</td></tr>` : ''}</tbody></table>
  <table class="summen">
    <tr class="grand"><td>Stornobetrag</td><td class="r">−${money(betrag)}</td></tr>
    ${ustRows}
  </table>
  <p class="steuer">${vatNote}</p>
  <div class="zahlung">${zahlung}</div>
  <p class="dank">Diese Stornorechnung hebt die Rechnung ${esc(order.invoiceNo)} auf. Bei Fragen antworte einfach auf unsere E-Mail.</p>`;
  return belegSeite({ title: `Stornorechnung ${st.nr || ''} · ${BRAND}`, co, body, pdf: 'storno.pdf' });
}
/**
 * Beim Wechsel auf „storniert“ (unter der Bestellsperre, vor writeOrder): Stornorechnung zu einer ausgestellten Rechnung
 * anlegen — einmal je Bestellung (order.storno = { nr, at }). Ohne Rechnung (Kasse nie abgeschlossen), bei einer Rechnung über
 * 0,00 € (100-%-Gutschein) oder wenn schon alles gutgeschrieben ist, gibt es nichts aufzuheben (nur ein Vermerk in der Historie).
 * Reihenfolge wie bei der Rechnung: Nummer ziehen → an der Bestellung speichern (scheitert das, geht die Nummer zurück bzw. die
 * Lücke wird protokolliert) → Zähler speichern → storno.html schreiben. So tragen
 * Beleg und Bestellung immer dieselbe Nummer. nachholen = true: nur eine fehlende storno.html zu einer gespeicherten Nummer schreiben.
 */
async function stornoBeleg(order, { nachholen = false } = {}) {
  if (!order.invoiceNo) return;
  const file = path.join(ORDERS, order.orderId, 'storno.html');
  if (!order.storno?.nr) {
    if (nachholen) return;
    const sb = stornoBetraege(order);
    if (sb.betrag <= 0) {
      // nichts aufzuheben: schon mit einer Gutschrift vollständig gutgeschrieben, oder die Rechnung lautet über 0,00 € (100-%-Gutschein)
      addHistory(order, order.status, sb.gutschrift > 0 ? `Keine Stornorechnung nötig: Rechnung ${order.invoiceNo} ist bereits vollständig gutgeschrieben`
        : `Keine Stornorechnung nötig: Rechnung ${order.invoiceNo} lautet über ${money(sb.entgelt)}`, 'system');
      return;
    }
    steuerDerRechnung(order);   // Altbestand: Steuerstatus der Rechnung jetzt festhalten (wird mit gespeichert)
    const nr = nextBelegNr('creditPrefix', 'nextCredit', DEFAULT_SETTINGS.creditPrefix);
    order.storno = { nr, at: new Date().toISOString() };
    addHistory(order, order.status, `Stornorechnung ${nr} zu Rechnung ${order.invoiceNo} ausgestellt`, 'system');
    try { await writeOrder(order); } catch (err) {
      belegNrFreigeben('creditPrefix', 'nextCredit', nr, `Stornorechnung zu ${order.orderId}: Bestellung nicht speicherbar (${err?.message || err})`);
      throw err;
    }
    await saveSettings().catch((err) => console.error(`Zähler nach Stornorechnung ${nr} nicht gespeichert (Nummer steht an der Bestellung):`, err?.message || err));
    if (existsSync(file)) { console.warn(`⚠️  ${order.orderId}: storno.html existiert bereits – ${nr} nicht als Datei geschrieben`); return; }
  }
  if (!existsSync(file)) await writeFileAtomic(file, stornoHTML(order));
}

// ---------------------------------------------------------------------------
// Einstellungen aus dem Admin prüfen (POST /api/admin/settings) — jedes Feld nach Typ und Bereich, Fehler als 400 mit deutscher
// Meldung und Feldname, bevor irgendetwas übernommen wird (nie 500, nie halb gespeichert). Beträge: Zahl ≥ 0 mit höchstens zwei
// Nachkommastellen (sonst rechneten Browser und Server verschieden), Grundpreise > 0. Der Admin schickt immer vollständige
// Objekte; Teil-Patches (ältere Skripte) werden mit dem gespeicherten Stand ergänzt. Gespeicherte Altwerte prüft loadSettings()
// nachsichtig (preiseBeimLaden: nur auf Cent runden und fehlende Teile auffüllen).
// ---------------------------------------------------------------------------
/** Betrag in € aus dem Admin: Zahl (oder Zahl als Text), min ≤ n ≤ max, höchstens 2 Nachkommastellen → auf Cent */
function betragAus(v, feld, { min = 0, max = 100000, groesserNull = false } = {}) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v.trim().replace(',', '.')) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) throw httpError(400, `${feld}: bitte eine Zahl angeben`);
  if (groesserNull && !(n > 0)) throw httpError(400, `${feld}: muss größer als 0 sein`);
  if (n < min || n > max) throw httpError(400, `${feld}: muss zwischen ${min} und ${max} liegen`);
  if (Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) throw httpError(400, `${feld}: höchstens zwei Nachkommastellen (Cent)`);
  return Math.round(n * 100) / 100;
}
const objAus = (v, feld) => { if (!v || typeof v !== 'object' || Array.isArray(v)) throw httpError(400, `${feld}: ungültiges Format`); return v; };
const boolAus = (v, feld) => { if (typeof v !== 'boolean') throw httpError(400, `${feld}: muss an oder aus sein (true/false)`); return v; };
/** Mengenstaffel [{ qty 2–50 ganz, off 0 bis < 100 % }] — doppelte Mengen abgelehnt, nach Menge sortiert */
function staffelAus(list, feld) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list) || list.length > 10) throw httpError(400, `${feld}: Liste mit höchstens 10 Stufen erwartet`);
  const out = list.map((t, i) => {
    objAus(t, `${feld}, Stufe ${i + 1}`);
    const qty = Number(t.qty);
    if (!Number.isInteger(qty) || qty < 2 || qty > 50) throw httpError(400, `${feld}, Stufe ${i + 1}: Menge muss eine ganze Zahl von 2 bis 50 sein`);
    const off = betragAus(t.off, `${feld}, Stufe ${i + 1} (Rabatt %)`, { max: 99.99 });
    return { qty, off };
  }).sort((a, b) => a.qty - b.qty);
  for (let i = 1; i < out.length; i++) if (out[i].qty === out[i - 1].qty) throw httpError(400, `${feld}: die Menge ${out[i].qty} steht doppelt`);
  return out;
}
/** Preise (settings.pricing) prüfen — Teil-Patch wird mit dem gespeicherten Stand ergänzt; Rückgabe: vollständiges pricing */
function preiseAus(raw) {
  const alt = settings.pricing || {};
  const p = { ...alt, ...objAus(raw, 'Preise') };
  if (p.currency !== undefined && p.currency !== 'EUR') throw httpError(400, 'Preise: Währung muss EUR sein');
  const produkt = (k, label) => {
    const x = { ...plainObj(alt[k]), ...objAus(p[k] ?? {}, `Preise ${label}`) };
    return {
      ...x,
      single: betragAus(x.single, `Grundpreis ${label}`, { groesserNull: true, max: 10000 }),
      ...(k === 'eierbecher' ? { untersetzer: betragAus(x.untersetzer ?? 0, 'Untersetzer-Aufpreis', { max: 10000 }) } : {}),
      discounts: staffelAus(x.discounts, `Mengenrabatt ${label}`),
    };
  };
  // Lampenschirme: Grundpreis, Preis je 100 g, Aufschläge, Mindestpreis (lampen-produkt.js)
  const lampe = lampenPreisPruefen(p.lampe ?? {}, lampenPreisLaden(alt.lampe));
  if (lampe.fehler) throw httpError(400, lampe.fehler);
  const ship = { ...plainObj(alt.shipping), ...objAus(p.shipping ?? {}, 'Versand') };
  const vol = { ...plainObj(alt.volumen), ...objAus(p.volumen ?? {}, 'Größenaufschlag') };
  const muster = objAus(p.muster ?? {}, 'Muster-Aufpreise');
  for (const k of Object.keys(muster)) if (MUSTER_KEYS.includes(k)) betragAus(muster[k] ?? 0, `Aufpreis ${k}`, { max: 10000 });
  return {
    ...p,
    currency: 'EUR',
    vase: produkt('vase', 'Vase'),
    eierbecher: produkt('eierbecher', 'Eierbecher'),
    lampe: lampe.werte,
    gravur: betragAus(p.gravur ?? 0, 'Gravur-Aufpreis', { max: 10000 }),
    farbschrift: betragAus(p.farbschrift ?? 0, 'Farbschrift-Aufpreis', { max: 10000 }),
    muster: sanitizeMuster(muster),
    volumen: { prozent: betragAus(vol.prozent ?? 0, 'Größenaufschlag %', { max: 1000 }), euro: betragAus(vol.euro ?? 0, 'Größenaufschlag €', { max: 10000 }) },
    shipping: { flat: betragAus(ship.flat, 'Versand pauschal', { max: 1000 }), freeFrom: betragAus(ship.freeFrom, 'Versandfrei ab', { max: 100000 }) },
  };
}
/**
 * Filament-Farben prüfen: id (eindeutig), Name, Hex-Farbe, Finish, aktiv, Notiz, Bestand, Aufpreis, Lieferzeit (nur Werktage,
 * Normalform „10–14 Werktage“ — leer = allgemeine Lieferzeit, pricing.js lieferzeitNorm) und aufAnfrage (sichtbar, aber nicht bestellbar)
 */
function farbenAus(list, bisher = settings.colors) {
  if (!Array.isArray(list) || list.length > 200) throw httpError(400, 'Farben: Liste mit höchstens 200 Einträgen erwartet');
  const ids = new Set();
  // Admin-Tab von vor diesem Update (kennt Lieferzeit und „auf Anfrage“ nicht): fehlende Felder behalten den gespeicherten Wert
  const alt = new Map((Array.isArray(bisher) ? bisher : []).filter((c) => c && typeof c === 'object').map((c) => [String(c.id), c]));
  return list.map((c0, i) => {
    objAus(c0, `Farbe ${i + 1}`);
    const vorher = alt.get(String(c0.id ?? '').trim());
    const c = { ...c0 };
    if (c.lieferzeit === undefined && vorher?.lieferzeit !== undefined) c.lieferzeit = vorher.lieferzeit;
    if (c.aufAnfrage === undefined && vorher?.aufAnfrage !== undefined) c.aufAnfrage = vorher.aufAnfrage;
    const name = oneLine(c.name, 40);
    const pos = `Farbe „${name || i + 1}“`;
    const id = String(c.id ?? '').trim();
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) throw httpError(400, `${pos}: ungültige Kennung`);
    if (ids.has(id)) throw httpError(400, `${pos}: Kennung „${id}“ doppelt`);
    ids.add(id);
    if (!name) throw httpError(400, `Farbe ${i + 1}: bitte einen Namen angeben`);
    if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(c.hex ?? ''))) throw httpError(400, `${pos}: Farbwert muss eine Hex-Farbe sein (z. B. #a0a0a0)`);
    const finish = c.finish === undefined || c.finish === '' ? 'matt' : c.finish;
    if (!['matt', 'glanz', 'metall'].includes(finish)) throw httpError(400, `${pos}: Finish muss matt, glanz oder metall sein`);
    const stock = c.stock === undefined || c.stock === null || c.stock === '' ? null : Number(c.stock);
    if (stock !== null && !(Number.isFinite(stock) && stock >= 0 && stock <= 1e7)) throw httpError(400, `${pos}: Bestand muss eine Zahl ≥ 0 sein`);
    const lieferzeit = preisRegel.lieferzeitNorm(c.lieferzeit);
    if (lieferzeit === null) throw httpError(400, `${pos}: Lieferzeit bitte in Werktagen angeben, z. B. „10–14 Werktage“ oder „7 Werktage“ (Zahlen 1–${preisRegel.LIEFERZEIT_MAX_WT}) – leer lassen für die allgemeine Lieferzeit`);
    if (c.aufAnfrage !== undefined && typeof c.aufAnfrage !== 'boolean') throw httpError(400, `${pos}: „auf Anfrage“ muss ja oder nein sein`);
    return { ...c, id, name, hex: String(c.hex), finish, active: c.active === undefined ? true : !!c.active, note: oneLine(c.note, 200), stock,
      aufpreis: betragAus(c.aufpreis ?? 0, `${pos}: Aufpreis`, { max: 10000 }), lieferzeit, aufAnfrage: c.aufAnfrage === true };
  });
}
/** Gutscheine prüfen (nach mergeCoupons, Guthaben-Felder kommen vom Server): Code eindeutig, Art, Wert, Mindestbestellwert */
function gutscheineAus(list) {
  if (list.length > 500) throw httpError(400, 'Gutscheine: höchstens 500 Einträge');
  const codes = new Set();
  return list.map((c, i) => {
    const code = String(c.code ?? '').trim().toUpperCase();
    const pos = `Gutschein „${code || i + 1}“`;
    if (!/^[A-Z0-9_-]{2,40}$/.test(code)) throw httpError(400, `${pos}: Code muss 2–40 Zeichen lang sein (Buchstaben A–Z, Ziffern, - oder _)`);
    if (codes.has(code)) throw httpError(400, `${pos}: der Code steht doppelt`);
    codes.add(code);
    if (!['percent', 'fixed'].includes(c.type)) throw httpError(400, `${pos}: Art muss „% Rabatt“ oder „€ Betrag“ sein`);
    const value = c.type === 'percent'
      ? betragAus(c.value, `${pos}: Prozent`, { groesserNull: true, max: 100 })
      : betragAus(c.value, `${pos}: Betrag`, { groesserNull: true, max: 10000 });
    const g = !!c.guthaben;
    // Guthaben (Gutschrift aus einer Reklamation) gilt laut Gutschrift und AGB § 14 ohne Mindestbestellwert und auch während einer Aktion
    const minOrder = g ? 0 : betragAus(c.minOrder ?? 0, `${pos}: Mindestbestellwert`, { max: 100000 });
    const gueltigBis = g || c.gueltigBis === undefined || c.gueltigBis === null || c.gueltigBis === '' ? null : String(c.gueltigBis);
    if (gueltigBis !== null && !(/^\d{4}-\d{2}-\d{2}$/.test(gueltigBis) && Number.isFinite(Date.parse(gueltigBis)))) throw httpError(400, `${pos}: „gültig bis“ muss ein Datum sein`);
    const maxEinloesungen = g || c.maxEinloesungen === undefined || c.maxEinloesungen === null || c.maxEinloesungen === '' ? null : Number(c.maxEinloesungen);
    if (maxEinloesungen !== null && !(Number.isInteger(maxEinloesungen) && maxEinloesungen >= 1 && maxEinloesungen <= 100000)) throw httpError(400, `${pos}: „höchstens … Einlösungen“ muss eine ganze Zahl ab 1 sein`);
    const out = { ...c, code: g ? c.code : code, value, minOrder, active: !!c.active, mitAktion: g ? true : !!c.mitAktion };
    if (c.note !== undefined) out.note = oneLine(c.note, 200);
    if (gueltigBis) out.gueltigBis = gueltigBis; else delete out.gueltigBis;
    if (maxEinloesungen) out.maxEinloesungen = maxEinloesungen; else delete out.maxEinloesungen;
    return out;
  });
}
/** Druck-Schätzwerte: Minuten/Gramm je Stück > 0 */
function druckAus(raw) {
  const p = { ...DEFAULT_SETTINGS.printing, ...plainObj(settings.printing), ...objAus(raw, 'Druck-Schätzwerte') };
  const out = {};
  for (const k of Object.keys(DEFAULT_SETTINGS.printing)) {
    const n = Number(p[k]);
    if (!(Number.isFinite(n) && n > 0 && n <= 100000)) throw httpError(400, `Druck-Schätzwerte: ${k} muss eine Zahl größer als 0 sein`);
    out[k] = n;
  }
  return out;
}
/** Host-Name eines SMTP-Servers (ohne Schema, Port, Pfad oder Leerzeichen) */
const HOST_RE = /^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;
/**
 * Mail-Einstellungen prüfen (zusammengeführter Stand next, Passwort-Maske schon angewendet): Host, Port 1–65535, Verschlüsselung,
 * Adressen (Absender, Antwort, Admin — eine oder mehrere, mit Komma getrennt), öffentliche Shop-Adresse als absolute
 * http(s)-Adresse ohne Pfad (Pflicht bei aktivem Versand: sonst zeigen alle Links in Kundenmails ins Leere). → next normalisiert
 */
function mailAus(next) {
  for (const k of ['enabled', 'adminCopy', 'autoStatusMails', 'allowSelfSigned']) if (next[k] !== undefined) boolAus(next[k], `E-Mail: ${k}`);
  for (const k of ['host', 'user', 'from', 'fromName', 'replyTo', 'adminTo', 'publicUrl']) {
    if (next[k] === null || next[k] === undefined) next[k] = '';
    if (typeof next[k] !== 'string' || next[k].length > 500 || /[\x00-\x1f\x7f]/.test(next[k])) throw httpError(400, `E-Mail: ${k} ungültig`);
    next[k] = next[k].trim();
  }
  if (typeof next.pass !== 'string' || next.pass.length > 500) throw httpError(400, 'E-Mail: Passwort ungültig');
  if (next.host && !HOST_RE.test(next.host)) throw httpError(400, 'E-Mail: Host ungültig – nur den Servernamen eintragen, z. B. smtp.example.de (ohne smtp:// und ohne Port)');
  const port = typeof next.port === 'string' && next.port.trim() ? Number(next.port) : next.port;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw httpError(400, 'E-Mail: Port muss eine ganze Zahl von 1 bis 65535 sein');
  next.port = port;
  if (!['ssl', 'starttls', 'none'].includes(next.secure)) throw httpError(400, 'E-Mail: Verschlüsselung muss SSL/TLS, STARTTLS oder unverschlüsselt sein');
  if (next.from && !isEmail(next.from)) throw httpError(400, 'E-Mail: Absender-Adresse ungültig');
  if (next.replyTo && !isEmail(next.replyTo)) throw httpError(400, 'E-Mail: Antwort-Adresse (Reply-To) ungültig');
  if (next.adminTo) {
    const liste = next.adminTo.split(/[,;]/).map((x) => x.trim()).filter(Boolean);
    const falsch = liste.find((x) => !isEmail(x));
    if (!liste.length || falsch) throw httpError(400, `E-Mail: Admin-Adresse „${falsch || next.adminTo}“ ungültig – mehrere Adressen mit Komma trennen`);
    next.adminTo = liste.join(', ');
  }
  if (next.fromName.length > 100) throw httpError(400, 'E-Mail: Absender-Name zu lang (höchstens 100 Zeichen)');
  if (next.publicUrl) {
    let u = null;
    try { u = new URL(next.publicUrl); } catch { u = null; }
    if (!u || !['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash || (u.pathname !== '/' && u.pathname !== '')) {
      throw httpError(400, 'E-Mail: Öffentliche Shop-Adresse muss eine vollständige Adresse ohne Pfad sein, z. B. https://www.formsam.com');
    }
    next.publicUrl = u.origin;
  }
  if (next.enabled) {
    if (!next.host) throw httpError(400, 'E-Mail: Für den Versand fehlt der Host des SMTP-Servers');
    if (!next.publicUrl) throw httpError(400, 'E-Mail: Für den Versand fehlt die öffentliche Shop-Adresse (z. B. https://www.formsam.com) – sonst führen die Links in den Mails ins Leere');
  }
  return next;
}
/** PayPal-Angaben: Schalter als true/false, Client-ID nur aus Buchstaben/Ziffern/-/_ — aktiv nur mit Client-ID */
function paypalAus(next) {
  for (const k of ['enabled', 'sandbox']) boolAus(next[k], `PayPal: ${k === 'enabled' ? 'aktiv' : 'Sandbox'}`);
  next.clientId = String(next.clientId ?? '').trim();
  if (next.clientId.length > 200 || !/^[A-Za-z0-9_-]*$/.test(next.clientId)) throw httpError(400, 'PayPal: Client-ID ungültig');
  if (typeof next.secret !== 'string' || next.secret.length > 500) throw httpError(400, 'PayPal: Secret ungültig');
  if (next.enabled && !next.clientId) throw httpError(400, 'PayPal: Zum Einschalten fehlt die Client-ID');
  return next;
}
/**
 * Gespeicherte Preise beim Start: nur auf Cent runden (ältere Stände mit 3 Nachkommastellen) und fehlende Teile (Versand, Staffeln,
 * Währung) aus den Standardwerten auffüllen — mit Meldung im Protokoll, ohne den Shop anzuhalten
 */
function preiseBeimLaden(pr) {
  const p = plainObj(pr);
  const warn = (t) => console.warn(`⚠️  Preise: ${t}`);
  const cent = (obj, k, wo) => {
    const n = Number(obj[k]);
    if (Number.isFinite(n) && Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) { obj[k] = Math.round(n * 100) / 100; warn(`${wo} auf Cent gerundet (${n} → ${obj[k]})`); }
  };
  if (p.currency !== 'EUR') { if (p.currency !== undefined) warn(`Währung „${p.currency}“ → EUR`); p.currency = 'EUR'; }
  for (const k of ['vase', 'eierbecher']) {
    if (!p[k] || typeof p[k] !== 'object') { p[k] = structuredClone(DEFAULT_SETTINGS.pricing[k]); warn(`${k} fehlte – Standardpreise eingesetzt`); }
    cent(p[k], 'single', `Grundpreis ${k}`);
    if (k === 'eierbecher') cent(p[k], 'untersetzer', 'Untersetzer');
    if (!Array.isArray(p[k].discounts)) p[k].discounts = [];
  }
  p.lampe = lampenPreisLaden(p.lampe);   // fehlt vor dem Verkaufsstart der Lampenschirme (31.12.2026) → Vorgabe
  if (!p.shipping || typeof p.shipping !== 'object') { p.shipping = { ...DEFAULT_SETTINGS.pricing.shipping }; warn('Versand fehlte – Standard eingesetzt'); }
  for (const k of ['flat', 'freeFrom']) cent(p.shipping, k, `Versand ${k}`);
  cent(p, 'gravur', 'Gravur-Aufpreis');
  if (p.volumen && typeof p.volumen === 'object') cent(p.volumen, 'euro', 'Größenaufschlag €');
  return p;
}

// ---------------------------------------------------------------------------
// PayPal (REST) — aktiv, sobald in den Einstellungen Zugangsdaten hinterlegt sind
// ---------------------------------------------------------------------------
function paypalBase() {
  return settings.paypal.sandbox ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
}
// Zugriffstoken bis kurz vor Ablauf (expires_in) wiederverwenden — je Zugangsdaten; jeder PayPal-Aufruf mit Zeitlimit
const PAYPAL_TIMEOUT_MS = Math.max(1000, parseInt(process.env.PAYPAL_TIMEOUT_MS || '30000', 10) || 30_000);   // Umgebung nur für tools/test-paypal.mjs
let paypalTokenCache = null;   // { key: SHA-256(sandbox|clientId|secret), token, bis }
async function paypalToken() {
  const key = sha256(`${!!settings.paypal.sandbox}|${settings.paypal.clientId}|${settings.paypal.secret}`);
  if (paypalTokenCache?.key === key && paypalTokenCache.bis > Date.now()) return paypalTokenCache.token;
  const auth = Buffer.from(`${settings.paypal.clientId}:${settings.paypal.secret}`).toString('base64');
  const r = await fetch(`${paypalBase()}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(PAYPAL_TIMEOUT_MS),
  });
  if (!r.ok) throw new Error('PayPal-Auth fehlgeschlagen');
  const j = await r.json();
  const gueltig = Number(j?.expires_in) || 0;   // Sekunden (üblich: 32400)
  if (j?.access_token && gueltig > 600) paypalTokenCache = { key, token: j.access_token, bis: Date.now() + (gueltig - 300) * 1000 };
  return j?.access_token;
}
/** Aufruf der PayPal-REST-API (pfad ab /v1 bzw. /v2) mit Zeitlimit; 401 → gemerktes Token verwerfen */
async function paypalFetch(pfad, opts = {}) {
  const r = await fetch(`${paypalBase()}${pfad}`, { ...opts, signal: AbortSignal.timeout(PAYPAL_TIMEOUT_MS) });
  if (r.status === 401) paypalTokenCache = null;
  return r;
}
const paypalEnabled = () => !!(settings.paypal?.enabled && settings.paypal?.clientId);
const PAYPAL_ID_RE = /^[A-Z0-9]{10,30}$/;
// Eingelöste Zahlungen (data/paypal-captures.json): PayPal-Order-ID → { amount, currency, capturedAt, usedBy, status, grund? } — status des
// Einzugs COMPLETED oder PENDING (bei PayPal noch in Prüfung, grund = status_details.reason; ältere Einträge ohne status: COMPLETED).
// Der Checkout gilt nur als bezahlt, wenn die ID hier mit passendem Betrag liegt und noch keiner Bestellung zugeordnet ist.
// Gekürzt (älteste zuerst, höchstens CAPTURES_MAX) werden nur Einzüge ohne Bestellung, Erstattung oder Problem — verbrauchte und
// erstattete IDs bleiben für immer (wenige Bytes je Zahlung): Sonst nähme der Checkout eine alte ID nach 500 neueren Einzügen wieder an,
// weil PayPal die Order auch nach einer Erstattung weiter als COMPLETED meldet. Zusätzlich kennt paypalVerbraucht jede PayPal-ID, die an
// einer Bestellung hängt (beim Start aus allen Bestellungen, dann bei jeder neuen) — auch aus der Zeit, als die Datei noch alles kürzte.
const CAPTURES_FILE = path.join(DATA, 'paypal-captures.json');
const CAPTURES_MAX = 500;
let paypalCaptures = {};
const paypalVerbraucht = new Set();
// Unlesbar beim Start → Startabbruch wie users.json (leer weiterzulaufen hieße, eine eingelöste Zahlung ein zweites Mal anzunehmen)
function loadCaptures() { paypalCaptures = ladeDatei(CAPTURES_FILE, { pruefe: (v) => (v === null ? {} : nurObjekt(v)) }) || {}; }
const capturesSchreiben = speicherKette(CAPTURES_FILE, () => JSON.stringify(paypalCaptures, null, 2));
async function saveCaptures() {
  const offen = Object.keys(paypalCaptures).filter((id) => { const c = paypalCaptures[id]; return !c?.usedBy && !c?.erstattet && !c?.problem; });
  if (offen.length > CAPTURES_MAX) for (const id of offen.slice(0, offen.length - CAPTURES_MAX)) delete paypalCaptures[id];   // älteste zuerst (Einfügereihenfolge)
  await capturesSchreiben();
}
/**
 * Einzug aus einer Antwort von PayPal (direkter Einzug POST …/capture oder Nachfrage GET …/orders/<id>) — EINE Regel für
 * /api/paypal/capture und verifyPaypalCapture. Es zählt nicht die Order: status COMPLETED meldet PayPal auch, wenn der Einzug
 * abgelehnt wurde (z. B. vom Betrugsfilter: captures[0] DECLINED, status_details.reason DECLINED_BY_RISK_FRAUD_FILTERS, oder FAILED),
 * und weiter nach einer Erstattung. Es zählt der Einzug selbst, captures[0], ohne Erstattungen:
 *   COMPLETED → das Geld ist da (Bestellung bezahlt)
 *   PENDING   → PayPal prüft noch (Grund in status_details.reason; kann später noch abgelehnt werden) — Bestellung ja, bezahlt nein
 * Betrag und Währung nur aus dem Einzug. → { status, amount, currency, grund? } oder null (DECLINED, FAILED, REFUNDED …, Order nicht
 * COMPLETED: nicht annehmen — kein Einzug in der Antwort heißt aber nicht „kein Geld da“, siehe paypalEinzugAbgelehnt).
 */
function paypalEinzugAus(j) {
  const zahlung = j?.purchase_units?.[0]?.payments, einzug = zahlung?.captures?.[0];
  const erstattet = Array.isArray(zahlung?.refunds) && zahlung.refunds.length > 0;
  if (j?.status !== 'COMPLETED' || !einzug || erstattet || !['COMPLETED', 'PENDING'].includes(einzug.status)) return null;
  const grund = einzug.status === 'PENDING' ? String(einzug.status_details?.reason ?? '').replace(/[^A-Z0-9_]/gi, '').slice(0, 60) : '';
  return { status: einzug.status, amount: String(einzug.amount?.value ?? ''), currency: String(einzug.amount?.currency_code ?? ''), ...(grund ? { grund } : {}) };
}
/**
 * Sicher kein Geld da: Die Antwort enthält einen Einzug, und der gilt nicht (DECLINED, FAILED, REFUNDED … bzw. erstattet). Fehlt der
 * Einzug in der Antwort (kurze Antwort ohne purchase_units — ohne „Prefer: return=representation“ ist das bei PayPal der Standard),
 * ist das kein „abgelehnt“: dann wird nachgefragt, nie „es wurde nichts abgebucht“ geraten.
 */
function paypalEinzugAbgelehnt(j) {
  const zahlung = j?.purchase_units?.[0]?.payments, einzug = zahlung?.captures?.[0];
  return !!einzug && (!['COMPLETED', 'PENDING'].includes(einzug.status) || (Array.isArray(zahlung.refunds) && zahlung.refunds.length > 0));
}
/** Eintrag für den Capture-Speicher aus paypalEinzugAus (status fehlt bei älteren Einträgen = COMPLETED) */
const paypalCaptureEintrag = (e) => ({ amount: e.amount, currency: e.currency, capturedAt: new Date().toISOString(), usedBy: null, status: e.status, ...(e.grund ? { grund: e.grund } : {}) });
/**
 * Zahlung zu einer PayPal-Order-ID bestätigen: aus dem Capture-Speicher, sonst Nachfrage bei PayPal (Einzug nach paypalEinzugAus —
 * dieselbe Regel wie beim direkten Einzug). Liefert den Eintrag oder wirft einen Fehler mit lesbarer Meldung; abgelehnt = true, wenn
 * PayPal einen Einzug meldet, der nicht gilt (abgelehnt, fehlgeschlagen, erstattet — paypalEinzugAbgelehnt); keinEinzug = true, wenn
 * sicher nichts eingezogen ist (PayPal kennt die Order nicht — 404 — bzw. sie ist CREATED/SAVED/APPROVED/VOIDED/PAYER_ACTION_REQUIRED
 * ohne Einzug). Sonst (kein Zugriffstoken, Zeitlimit, 5xx, unlesbare Antwort) ist offen, ob das Geld da ist.
 */
async function verifyPaypalCapture(id) {
  let cap = paypalCaptures[id];
  if (!cap) {
    const token = await paypalToken();
    const r = await paypalFetch(`/v2/checkout/orders/${id}`, { headers: { Authorization: `Bearer ${token}` } });
    const j = r.ok ? await r.json() : null;
    const einzug = paypalEinzugAus(j);
    const keinEinzug = r.status === 404 || (['CREATED', 'SAVED', 'APPROVED', 'VOIDED', 'PAYER_ACTION_REQUIRED'].includes(j?.status) && !j.purchase_units?.[0]?.payments?.captures?.length);
    if (!einzug) throw Object.assign(new Error(keinEinzug ? 'Zahlung nicht bestätigt (kein Einzug)' : 'Zahlung nicht bestätigt'), { abgelehnt: paypalEinzugAbgelehnt(j), keinEinzug });
    cap = paypalCaptureEintrag(einzug);
    paypalCaptures[id] = cap;
  }
  return cap;
}
/** Einzug bei PayPal noch in Prüfung (PENDING) — die Bestellung entsteht, gilt aber erst nach „Zahlung eingegangen“ als bezahlt */
const paypalCaptureAusstehend = (cap) => cap?.status === 'PENDING';
/**
 * Erstattung (Reklamation) über die PayPal-API: Capture-ID zur PayPal-Order holen, dann Teil-/Vollerstattung.
 * Wirft Fehler mit lesbarer Meldung; PayPal-Request-Id macht den Aufruf je Reklamation idempotent.
 */
async function paypalRefund(order, amount) {
  if (!paypalEnabled() || !settings.paypal?.secret) throw new Error('PayPal ist nicht aktiviert (Client-ID/Secret fehlen in den Einstellungen)');
  const id = String(order.paypalOrderId || '');
  if (!PAYPAL_ID_RE.test(id)) throw new Error('Die Bestellung hat keine gültige PayPal-Zahlungs-ID');
  const token = await paypalToken();
  const hdr = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const r = await paypalFetch(`/v2/checkout/orders/${id}`, { headers: hdr });
  const j = r.ok ? await r.json() : null;
  if (!j) throw new Error(`Zahlung ${id} bei PayPal nicht gefunden (HTTP ${r.status})`);
  const cap = j.purchase_units?.[0]?.payments?.captures?.[0];
  if (!cap?.id) throw new Error('Zu dieser Zahlung liegt bei PayPal kein Zahlungseinzug (Capture) vor');
  const rr = await paypalFetch(`/v2/payments/captures/${cap.id}/refund`, {
    method: 'POST',
    // Interne Idempotenz-Kennung (nicht sichtbar) — Präfix bleibt, damit eine wiederholte Erstattung nicht doppelt ausgezahlt wird
    headers: { ...hdr, 'PayPal-Request-Id': `ovju-rekla-${order.orderId}-${Date.parse(order.reklamation?.createdAt) || 0}` },
    body: JSON.stringify({
      amount: { value: Number(amount).toFixed(2), currency_code: cap.amount?.currency_code || settings.pricing.currency },
      note_to_payer: `Erstattung zu Bestellung ${order.orderId}`,
    }),
  });
  const rj = await rr.json().catch(() => ({}));
  if (!rr.ok || !['COMPLETED', 'PENDING'].includes(rj.status)) {
    throw new Error(rj.details?.[0]?.description || rj.message || `PayPal antwortet mit HTTP ${rr.status}`);
  }
  return { id: String(rj.id || ''), status: rj.status };
}

// ---------------------------------------------------------------------------
// Kasse mit PayPal: vor der Zahlung dieselben Prüfungen wie beim Checkout (pruefeKasse), Preisgarantie ab dem Klick auf
// „Jetzt kaufen“ und ein Sicherheitsnetz, falls der Checkout nach eingezogener Zahlung trotzdem ablehnt.
//   /api/paypal/create merkt sich je PayPal-Order-ID den geprüften Stand (Warenkorb-Hash, Gutschein, Summen, Zeitpunkt der
//   Beschaffenheits-Bestätigung). Der Checkout übernimmt genau diese Summen, wenn Warenkorb und eingezogener Betrag passen —
//   endet in der Zwischenzeit eine Aktion oder ändert der Admin Preise, bleibt es beim bezahlten Betrag. Im Speicher, 3 Stunden
//   (nach einem Neustart rechnet der Checkout wie bei Vorkasse neu). Lehnt der Checkout nach dem Einzug ab, wird die Zahlung
//   automatisch über PayPal erstattet; klappt das nicht, bekommt der Shop eine Mail und einen Hinweis im Admin.
// ---------------------------------------------------------------------------
const MAX_POSITIONEN = 20;   // verschiedene Designs je Bestellung (Client begrenzt den Warenkorb genauso)
const PAYPAL_PENDING_TTL = 3 * 3600e3;
// Einzug einer ID, die der Shop nicht (mehr) kennt → Nachfrage bei PayPal: höchstens so viele ohne Einzug je Anschluss und Stunde (eine
// eingezogene zählt nicht) — niemand soll den Shop zum Abfragen fremder PayPal-IDs benutzen
const PAYPAL_UNBEKANNT_IP_MAX = 10;
const paypalPending = new Map();   // PayPal-Order-ID → { hash, totals, lieferzeit, beschaffenheitAt, at, kunde: { name, email } }
const paypalEinzug = new Map();    // PayPal-Order-ID → laufender Einzug (Promise → 'eingezogen' | 'abgelehnt' | 'fehler' | 'unklar')
// Einzüge, deren Ausgang (noch) nicht feststeht: PayPal-Order-ID → { seit, versuch, betrag, waehrung, kunde, pend, laeuft? } — in
// data/paypal-unklar.json (mit der Preisgarantie pend), so übersteht alles einen Neustart (beschädigt → beiseitegelegt, kein Startabbruch).
//   laeuft: Jeder Einzug wird VOR dem Aufruf bei PayPal hier vermerkt (paypalEinzugVermerken) und nach einem eindeutigen Ergebnis
//     (eingezogen und gespeichert, abgelehnt, sicher nicht eingezogen) wieder entfernt. Bleibt der Vermerk stehen, weil der Shop mitten
//     im Einzug neu gestartet wurde, holt loadPaypalUnklar ihn als unterbrochen zurück — wie einen unklaren (sonst sagte der Shop danach
//     zu dieser ID „nichts abgebucht“, obwohl PayPal eingezogen haben kann, und die Kasse begänne eine zweite Zahlung).
//   unklar (ohne laeuft): PayPal antwortete mit 5xx bzw. gar nicht, und die Nachfrage klärte es nicht — Mail an den Shop (einmal).
// Solange ein Eintrag steht, zeigt der Admin einen Hinweis (paypalHinweise, Aktion „Bei PayPal prüfen“ → paypalUnklarKlaeren), und der
// Shop sagt zu dieser ID nie „es wurde nichts abgebucht“: Sie bleibt einziehbar (paypalPending wird nicht aufgeräumt), ihre Reservierung
// fest, und eine Ablehnung eines weiteren Versuchs führt zur Nachfrage statt zu 'fehler'. Erledigt, wenn ein weiterer Einzug bzw. eine
// Nachfrage es klärt (eingezogen, abgelehnt, sicher kein Einzug — die Nachfrage im 10-Minuten-Aufräumen frühestens 10 Minuten nach dem
// letzten Versuch, paypalUnklarNachfragen), spätestens nach PAYPAL_UNKLAR_MS.
const PAYPAL_UNKLAR_FILE = path.join(DATA, 'paypal-unklar.json');
const PAYPAL_UNKLAR_MS = 30 * TAG_MS;
const paypalUnklar = new Map();
const paypalUnklarSchreiben = speicherKette(PAYPAL_UNKLAR_FILE, () => JSON.stringify(Object.fromEntries(paypalUnklar), null, 2));
const paypalUnklarSpeichern = () => paypalUnklarSchreiben().catch((e) => console.error('paypal-unklar.json konnte nicht gespeichert werden:', e?.message || e));
const paypalUnklarErledigt = (id) => { if (paypalUnklar.delete(id)) paypalUnklarSpeichern(); };
/** Eintrag für paypalUnklar aus der Preisgarantie (Betrag und Kundschaft für Hinweis und Mail) */
const paypalUnklarEintrag = (pend) => ({ seit: new Date().toISOString(), betrag: pend.totals.total.toFixed(2), waehrung: settings.pricing.currency,
  kunde: { name: pend.kunde?.name || '', email: pend.kunde?.email || '' }, pend });
/**
 * Einzug beginnt: vor dem Aufruf bei PayPal vermerken (neu: laeuft; schon unklar: bleibt so) mit versuch = jetzt — im Speicher sofort
 * (paypalPendingAufraeumen lässt die ID dann stehen), → Promise, erfüllt, wenn data/paypal-unklar.json geschrieben ist (sonst Fehler:
 * dann nicht einziehen)
 */
function paypalEinzugVermerken(id, pend) {
  paypalUnklar.set(id, { ...(paypalUnklar.get(id) || { laeuft: true, ...paypalUnklarEintrag(pend) }), versuch: new Date().toISOString() });
  return paypalUnklarSchreiben();
}
/** Beim Start (nach Einstellungen und Capture-Speicher): offene unklare bzw. unterbrochene Einzüge mit Preisgarantie und fester Reservierung zurückholen */
function loadPaypalUnklar() {
  const d = ladeDatei(PAYPAL_UNKLAR_FILE, { pruefe: (v) => (v === null ? {} : nurObjekt(v)), beiseite: true }) || {};
  for (const [id, u] of Object.entries(d)) {
    if (!PAYPAL_ID_RE.test(id) || !u?.pend?.totals || !u.kunde || paypalCaptures[id] || !(Date.now() - Date.parse(u.seit) < PAYPAL_UNKLAR_MS)) continue;
    paypalUnklar.set(id, u);
    paypalPending.set(id, u.pend);
    paypalEinzugSperre(id, u.pend, { nurMerken: true });
    if (u.laeuft) console.warn(`❓ PayPal ${id}: Einzug durch den Neustart unterbrochen (${u.betrag} ${u.waehrung}, ${u.kunde.email || 'ohne Adresse'}) – gilt als unklar, Nachfrage bei PayPal folgt`);
  }
}
const kasseHash = (items, couponCode) => sha256(JSON.stringify({ items, coupon: String(couponCode || '').trim().toUpperCase() }));
/**
 * Preisgarantie abgelaufen (PAYPAL_PENDING_TTL): Die Reservierung der Zahlung hält nichts mehr — nie eingezogen, kommt sie nicht mehr
 * zustande (Einzug → Nachfrage bei PayPal → 404); eingezogen, aber ohne Bestellung, prüft der Checkout ohne Garantie neu wie bei
 * Vorkasse. Ausnahmen: ein gerade laufender Einzug (paypalEinzug) und Einzug vermerkt bzw. unklar (paypalUnklar) — die Zahlung bleibt
 * einziehbar, bis es geklärt ist; geklärt heißt auch: der Capture-Speicher kennt sie inzwischen (z. B. über die Nachfrage des Checkouts).
 */
function paypalPendingAufraeumen(now = Date.now()) {
  for (const [id, u] of paypalUnklar) if (paypalCaptures[id] || !(now - Date.parse(u.seit) < PAYPAL_UNKLAR_MS)) paypalUnklarErledigt(id);
  for (const [id, e] of paypalPending) {
    if (now - e.at <= PAYPAL_PENDING_TTL || paypalUnklar.has(id) || paypalEinzug.has(id)) continue;
    paypalPending.delete(id);
    untrackCouponUse(`paypal:${id}`);
  }
}
const PAYPAL_NACHFRAGE_NACH_MS = 10 * 60e3, PAYPAL_NACHFRAGE_JE_LAUF = 3;
const PAYPAL_EINZUG_LAEUFT_ISSUES = ['ORDER_ALREADY_CAPTURED', 'PREVIOUS_REQUEST_IN_PROGRESS', 'ORDER_COMPLETION_IN_PROGRESS'];
/**
 * Unklaren bzw. unterbrochenen Einzug bei PayPal nachfragen (10-Minuten-Aufräumen, Admin „Bei PayPal prüfen“) — dieselbe Regel wie beim
 * Einzug (verifyPaypalCapture). → 'eingezogen' (Capture-Speicher; ohne Bestellung greift der Hinweis „gehört zu keiner Bestellung“,
 * Mail an den Shop; die Preisgarantie gilt ab jetzt — mit offenem Tab schließt die Kasse über „Zahlung prüfen“ ab) | 'abgelehnt' (ID
 * verbraucht, Reservierung gelöst) | 'kein' (sicher kein Einzug: Reservierung nicht mehr fest, die ID bleibt einziehbar, solange
 * paypalPending sie kennt — ein späterer Einzug prüft wieder mit paypalEinzugSperre) | 'frueh' (noch kein Einzug, aber der letzte
 * Versuch ist keine PAYPAL_NACHFRAGE_NACH_MS her: PayPal kann ihn noch buchen — bleibt wie im 10-Minuten-Aufräumen offen) | 'unklar'
 * (Nachfrage gescheitert, bleibt) | 'laeuft' (gerade ein Einzug) | 'erledigt' (steht nicht mehr aus). freigeben: der Inhaber hat in
 * seinem PayPal-Konto nachgesehen — wie 'kein', ohne Nachfrage (ebenfalls erst PAYPAL_NACHFRAGE_NACH_MS nach dem Versuch, sonst 'frueh').
 */
async function paypalUnklarKlaeren(id, { freigeben = false } = {}) {
  const u = paypalUnklar.get(id);
  if (!u || paypalCaptures[id]) return 'erledigt';
  if (paypalEinzug.has(id)) return 'laeuft';
  // Auch „freigeben“ erst PAYPAL_NACHFRAGE_NACH_MS nach dem letzten Versuch: Bucht PayPal langsamer als unser Zeitlimit, steht im
  // PayPal-Konto bis dahin womöglich noch nichts — freigegeben sagte die Kasse „nichts abgebucht“, die Abbuchung bliebe ohne Eintrag
  const zuFrueh = () => Date.now() - Date.parse(u.versuch || u.seit) < PAYPAL_NACHFRAGE_NACH_MS;
  if (freigeben && zuFrueh()) return 'frueh';
  let erg = 'kein';
  if (!freigeben) {
    try { await verifyPaypalCapture(id); await saveCaptures(); erg = 'eingezogen'; } catch (err) {
      if (!err?.abgelehnt && !err?.keinEinzug) { console.warn(`❓ PayPal ${id}: Nachfrage zum unklaren Einzug gescheitert (${err?.message || err}) – bleibt offen`); return 'unklar'; }
      if (err.abgelehnt) erg = 'abgelehnt';
    }
    if (paypalUnklar.get(id) !== u || paypalEinzug.has(id)) return paypalCaptures[id] ? 'eingezogen' : 'erledigt';   // inzwischen anders geklärt
    // „kein Einzug“ gilt erst PAYPAL_NACHFRAGE_NACH_MS nach dem letzten Versuch (wie im 10-Minuten-Aufräumen): Ein Einzug, der bei
    // PayPal länger braucht als unser Zeitlimit, steht bis dahin noch als APPROVED da — jetzt geklärt, sagte die Kasse auf „Zahlung
    // prüfen“ „nichts abgebucht“, PayPal buchte trotzdem ab, und die Kundin zahlte ein zweites Mal (eingezogen bzw. abgelehnt gilt sofort)
    if (erg === 'kein' && zuFrueh()) return 'frueh';
  }
  if (erg === 'eingezogen') {
    const pend = paypalPending.get(id);
    if (pend) pend.at = Date.now();
    console.warn(`💶 PayPal ${id}: unklarer Einzug geklärt – PayPal hat ${paypalCaptures[id].amount} ${paypalCaptures[id].currency} abgebucht (${u.kunde.email || 'ohne Adresse'})`);
    paypalOhneBestellungMelden(id, u);
  } else if (erg === 'abgelehnt') {
    paypalPending.delete(id);
    untrackCouponUse(`paypal:${id}`);
    console.warn(`⛔ PayPal ${id}: unklarer Einzug geklärt – abgelehnt, nichts abgebucht`);
  } else {
    paypalEinzugFrei(id);
    console.warn(`✅ PayPal ${id}: unklarer Einzug geklärt – ${freigeben ? 'laut Inhaber' : 'laut PayPal'} nicht abgebucht, Gutschein/Guthaben zählt nicht mehr fest`);
  }
  paypalUnklarErledigt(id);
  paypalPendingAufraeumen();
  return erg;
}
/**
 * 10-Minuten-Aufräumen: unklare bzw. unterbrochene Einzüge, deren letzter Versuch mindestens 10 Minuten her ist (dann ist auch ein
 * Einzug, der bei PayPal noch lief, durch), bei PayPal nachfragen — höchstens 3 je Lauf; gescheitert → beim nächsten Lauf wieder
 * (ans Ende der Reihe, damit andere drankommen)
 */
async function paypalUnklarNachfragen(now = Date.now()) {
  if (!paypalEnabled()) return;
  const faellig = [...paypalUnklar].filter(([id, u]) => !paypalEinzug.has(id) && !(now - Date.parse(u.versuch || u.seit) < PAYPAL_NACHFRAGE_NACH_MS)).slice(0, PAYPAL_NACHFRAGE_JE_LAUF);
  for (const [id, u] of faellig) {
    const erg = await paypalUnklarKlaeren(id).catch((err) => { console.error(`PayPal ${id}: Nachfrage fehlgeschlagen:`, err?.message || err); return 'unklar'; });
    if (erg === 'unklar' && paypalUnklar.get(id) === u) { paypalUnklar.delete(id); paypalUnklar.set(id, u); }
  }
}
// auch ohne PayPal-Verkehr: eine eingezogene Zahlung ohne Bestellung hält ihren Platz bzw. ihr Guthaben nicht länger als die Garantie;
// unklare Einzüge klären sich ohne die Kasse
setInterval(() => { paypalPendingAufraeumen(); paypalUnklarNachfragen(); }, 10 * 60e3).unref();
/** Reservierung einer PayPal-Zahlung ('paypal:<ID>' bzw. vorläufig 'paypal:neu-…') wie eine offene Kasse — immer mit eigenem Zeitpunkt (jetzt) */
const paypalReservieren = (key, coupon, email) => trackCouponUse({ orderId: key, coupon, status: 'neu', createdAt: new Date().toISOString(), customer: { email } });
/**
 * Doppelte Einlösung wird beim GELD verhindert, nicht beim Anlegen: Vor dem Einzug einer PayPal-Zahlung mit einem Gutschein mit
 * Höchstzahl bzw. einem Guthaben — synchron, vor dem ersten await, damit zwei gleichzeitige Einzüge sich sehen — passt die Einlösung
 * jetzt noch? Gezählt werden feste Einlösungen (Bestellungen) und andere eingezogene bzw. gerade einziehende PayPal-Zahlungen (einzug),
 * auch eigene: zwei Tabs, Gerätewechsel, eine Vorkasse-Bestellung derselben Kundin, der letzte Platz an zwei Kundinnen gleichzeitig,
 * eine Zahlung jenseits ihres 2-Stunden-Fensters. Offene Reservierungen zählen hier nicht (die hat /api/paypal/create berücksichtigt;
 * sie sind kein Geld). → Meldung (dann nichts einziehen, PayPal nicht aufrufen) oder null — dann zählt die Reservierung 'paypal:<ID>'
 * ab jetzt als einzug fest (auch über ihr Fenster hinaus: der Checkout bucht über die Preisgarantie ohne neue Prüfung), bis die
 * Bestellung sie übernimmt, paypalPending sie aufräumt oder paypalEinzugFrei sie zurücknimmt. nurMerken: ohne Prüfung nur fest
 * vermerken (Einzug schon einmal unklar geblieben — der erste Versuch kann durch sein und zählt seitdem; Neustart).
 */
function paypalEinzugSperre(id, pend, { nurMerken = false } = {}) {
  const tc = pend?.totals?.coupon;
  const gc = tc && !tc.empfehlung ? couponByCode(tc.code) : null;
  const guthaben = isGuthaben(gc);
  if (!gc || !(guthaben || gc.maxEinloesungen > 0)) return null;
  const code = String(tc.code).trim().toUpperCase(), key = `paypal:${id}`;
  let n = 0, used = 0;
  for (const [k, e] of couponUse.get(code) || []) if (k !== key && einloesungFest(e)) { n++; used += e.off; }
  if (!nurMerken && guthaben && euro(gc.value) - used + 0.005 < euro(tc.off)) {
    return `Dein Guthaben „${gc.code}“ wurde inzwischen anderweitig eingelöst – es wurde nichts abgebucht. Bitte starte die Bezahlung neu, die Kasse zeigt dir, was vom Guthaben noch übrig ist.`;
  }
  if (!nurMerken && !guthaben && n >= gc.maxEinloesungen) return `Der Gutschein „${gc.code}“ ist inzwischen vergeben – es wurde nichts abgebucht. Bitte starte die Bezahlung ohne ihn neu.`;
  if (!couponUse.has(code)) couponUse.set(code, new Map());
  const e = couponUse.get(code).get(key);
  if (e) e.einzug = true;
  else couponUse.get(code).set(key, { off: Number(tc.off) || 0, fest: false, einzug: true, at: Date.now(), email: pend.kunde?.email || null });
  return null;
}
/** Einzug sicher nicht erfolgt ('fehler'): Die Reservierung zählt wieder wie vor dem Einzug (offen, in ihrem Fenster) */
const paypalEinzugFrei = (id) => { for (const m of couponUse.values()) { const e = m.get(`paypal:${id}`); if (e) e.einzug = false; } };
// Antwort, wenn nicht feststeht, ob PayPal abgebucht hat — nie zu einer neuen Zahlung raten: dieselbe ID noch einmal einziehen
// (cart.js „Zahlung prüfen“; schon eingezogen → 422 ORDER_ALREADY_CAPTURED → Nachfrage → eingezogen)
const PAYPAL_UNKLAR = 'Wir konnten nicht sicher feststellen, ob PayPal abgebucht hat. Bitte schau kurz in dein PayPal-Konto und versuch es nicht mit einer neuen Zahlung – tipp stattdessen auf „Zahlung prüfen“: Dann sehen wir mit derselben Zahlung noch einmal nach, es wird nichts doppelt abgebucht. Klärt sich das nicht, melden wir uns bei dir und ordnen die Zahlung zu oder erstatten sie.';
/**
 * Einzug unklar: einmal je Zahlung im Protokoll, als Admin-Hinweis und per Mail an den Shop melden (mit PayPal-ID zum Nachsehen) und in
 * data/paypal-unklar.json festhalten (der Vermerk des Einzugs gilt ab jetzt als unklar) → Promise, erfüllt, wenn gespeichert (vor der
 * Antwort abwarten: ein Neustart gleich danach verliert den Stand sonst)
 */
function paypalUnklarMelden(id, pend) {
  const alt = paypalUnklar.get(id);
  if (alt && !alt.laeuft) return Promise.resolve();
  const u = { ...(alt || { ...paypalUnklarEintrag(pend), versuch: new Date().toISOString() }) };
  delete u.laeuft;
  paypalUnklar.set(id, u);
  const gespeichert = paypalUnklarSpeichern();
  console.warn(`❓ PayPal ${id}: Einzug unklar (${u.betrag} ${u.waehrung}, ${u.kunde.email || 'ohne Adresse'}) – bitte im PayPal-Konto nachsehen`);
  paypalShopMelden(id, u);
  return gespeichert;
}
/** Mail an den Shop zu einem unklaren Einzug (bzw. eingezogen: unklarer Einzug geklärt, abgebucht, aber noch ohne Bestellung) */
function paypalShopMelden(id, u, eingezogen = false) {
  (async () => {
    const admins = adminEmpfaenger();
    if (!admins.length) return;
    const m = adminPaypalUnklar({ p: { id, amount: u.betrag, currency: u.waehrung, seit: u.seit, customer: u.kunde, eingezogen }, settings, baseUrl: baseUrlFor(settings) });
    await mailer.queue({ to: admins, replyTo: antwortAn(u.kunde.email), subject: m.subject, text: m.text, html: m.html, kind: 'admin-paypal', ref: id });
  })().catch((err) => console.error(`PayPal ${id}: Meldung an den Shop fehlgeschlagen:`, err?.message || err));
}
/** Unklarer Einzug im Hintergrund geklärt: PayPal hat abgebucht, eine Bestellung gibt es (noch) nicht → Mail an den Shop */
const paypalOhneBestellungMelden = (id, u) => { if (!paypalCaptures[id]?.usedBy) paypalShopMelden(id, u, true); };
/**
 * Unsichtbare Formatzeichen (Unicode Cf: Bidi-Marken und -Einbettungen, Null-Breiten-Zeichen, weiches Trennzeichen, BOM …) entfernen
 * — sie kommen beim Kopieren aus Kontakten mit, sind auf Belegen unsichtbar und könnten die Leserichtung verdrehen
 */
const ohneFormatzeichen = (v) => String(v ?? '').replace(/\p{Cf}+/gu, '');
/**
 * Gravurtext und Farbname einer Position für Bestellung und Belege. Gravur = gravurSichtbar: ohne Steuer- und Formatzeichen,
 * die auch die Druckdatei weglässt, und nie gekürzt — die Länge begrenzt schon die Prüfung (lib/eingaben.js TEXT_MAX 40 wie
 * Design-Codes und Listen; das Kassenfeld hat 30), Beleg und Druckdatei tragen so denselben Text. Farbname ohne Steuerzeichen.
 */
const positionsText = (v) => ohneFormatzeichen(v).replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]+/g, ' ');
function positionSauber(l) {
  // Lampenschirm: Konfiguration hat pruefePositionen schon als normalisiert bestätigt — Zahlen und bekannte Kennungen, kein Freitext
  const config = l.config && typeof l.config.text === 'string' ? { ...l.config, text: gravurSichtbar(l.config.text) } : l.config;
  return { config, colorName: typeof l.colorName === 'string' ? positionsText(l.colorName).trim().slice(0, 80) : l.colorName };
}
/**
 * Kundendaten aus der Kasse: nur die bekannten Felder, ohne Steuerzeichen (C0/C1) und unsichtbare Formatzeichen, mit
 * Längengrenzen (Notiz darf Zeilenumbrüche haben) — auf Rechnung und PDF stehen so nur sichtbare Zeichen
 */
function kundeAus(raw) {
  const clip = (v, n, nl = false) => ohneFormatzeichen(v).replace(nl ? /[^\S\n]+|[\x00-\x08\x0b-\x1f\x7f-\x9f]+/g : /[\x00-\x1f\x7f-\x9f\u2028\u2029]+/g, ' ').trim().slice(0, n);
  return {
    name: clip(raw?.name, 120), email: clip(raw?.email, 254).toLowerCase(),
    street: clip(raw?.street, 200), zip: clip(raw?.zip, 20), city: clip(raw?.city, 120),
    note: clip(raw?.note, 1000, true),
  };
}
/**
 * Gemeinsame Prüfung für /api/paypal/create (vor der Zahlung) und /api/checkout: Adresse, Warenkorb (1–20 Positionen),
 * Produkt- und Farbsperre, gesonderte Vereinbarung zu Wasser und Standfestigkeit (§ 476 Abs. 1 Satz 2 BGB), Gutschein und der
 * in der Kasse angezeigte Gesamtbetrag (expectedTotal, § 312j Abs. 2 BGB / AGB § 6 Abs. 1: es gilt der Preis, den die Kasse
 * zeigt) — weicht er vom Server-Betrag ab, gibt es 409 statt einer Bestellung zu einem anderen Preis. Ebenso die angezeigte Lieferzeit
 * (expectedLieferzeit): ist die der Bestellung länger, 409 code 'lieferzeit'.
 * garantie = gemerkter Stand aus /api/paypal/create (Summen und Lieferzeit stehen fest, Vereinbarung wurde vor der Zahlung geprüft).
 * Empfehlungsprogramm: accountId = angemeldetes Konto (eigener Partner-Code gilt nicht), bremseIp = Anschluss für die Bremse gegen
 * Code-Raten (null = ungebremst, nichts gezählt — eine schon bezahlte PayPal-Kasse); totals.empfehlung = Zuordnung über den Code.
 * → { customer, items, totals, lieferzeit } oder { status, error, code?, total?, lieferzeit?, customer }
 */
function pruefeKasse(data, { garantie = null, accountId = null, bremseIp = null } = {}) {
  const customer = kundeAus(data?.customer);
  // Je Feld eine eigene Meldung; feld = Kassenfeld, das die Kasse markiert (ältere Kassen-Tabs zeigen nur die Meldung)
  const fehlt = (feld, error) => ({ status: 400, error, feld, customer });
  if (!customer.name) return fehlt('name', 'Bitte gib deinen Namen an.');
  if (!isEmail(customer.email)) return fehlt('email', 'Bitte gib eine gültige E-Mail-Adresse an (z. B. du@example.de).');
  if (!customer.street) return fehlt('street', 'Bitte gib Straße und Hausnummer an.');
  if (!customer.zip) return fehlt('zip', 'Bitte gib deine Postleitzahl an.');
  if (!customer.city) return fehlt('city', 'Bitte gib deinen Ort an.');
  // Umlaute vor dem @: die Bestätigung käme nie an (lib/eingaben.js emailLokalFehler — derselbe Text wie im Browser)
  const lokal = emailLokalFehler(customer.email);
  if (lokal) return fehlt('email', lokal);
  // PLZ nach dem Liefergebiet wie das Kassenfeld (plzFehler); Zahlart nur Vorkasse oder PayPal (alles andere wäre still als Vorkasse angelegt worden)
  const plz = plzFehler(customer.zip);
  if (plz) return fehlt('zip', plz);
  if (data.payment !== undefined && data.payment !== null && !['vorkasse', 'paypal'].includes(data.payment)) {
    return { status: 400, error: 'Unbekannte Zahlungsart – bitte Überweisung (Vorkasse) oder PayPal wählen.', customer };
  }
  const items = data?.items;
  if (!Array.isArray(items) || !items.length) return { status: 400, error: 'Warenkorb ist leer', customer };
  if (items.length > MAX_POSITIONEN) return { status: 400, error: `Höchstens ${MAX_POSITIONEN} verschiedene Designs pro Bestellung – bitte teil deine Bestellung auf.`, customer };
  if (garantie) return { customer, items, totals: garantie.totals, lieferzeit: garantie.lieferzeit || lieferzeitDerZeilen(garantie.totals.lines || items) };
  // Werte wie im Konfigurator, bekannte Farben (lib/eingaben.js) — bei PayPal schon vor der Zahlung geprüft (garantie = dieselben Positionen)
  const ungueltig = positionenFehler(items);
  if (ungueltig) return { status: 400, error: ungueltig, customer };
  // Produktschalter (Eierbecher, Lampenschirme) und aus dem Shop genommene Farben vor der Preisberechnung abweisen
  const sperre = produktSperre(items) || farbSperre(items);
  if (sperre) return { status: 400, error: sperre, customer };
  // Ohne die gesonderte Vereinbarung gälten die objektiven Anforderungen (§ 434 Abs. 3 BGB) — Kassen-Tabs von vor der
  // Umstellung schicken das Feld nicht und müssen neu laden
  const noetig = beschaffenheitNoetig(items);
  if (noetig.vase && data.beschaffenheit !== true) {
    return { status: 400, error: 'Bitte bestätige die Vereinbarung zu Wasser und Standfestigkeit (Häkchen in der Kasse) – fehlt das Häkchen, lade die Seite bitte neu.', customer };
  }
  if (noetig.lampe && data.beschaffenheitLampe !== true) {
    return { status: 400, error: `Bitte bestätige den Hinweis zum Lampenschirm (nur LED bis ${LAMPEN_LED_WATT} Watt, Häkchen in der Kasse) – fehlt das Häkchen, lade die Seite bitte neu.`, customer };
  }
  const gebremst = !!bremseIp && empfFehlGebremst(bremseIp);
  const totals = computeTotals(items, data.couponCode, { email: customer.email, accountId, selbstMail: customer.email, codePruefung: !gebremst });
  // Bremse gegen Code-Raten: unbekannter Code und eigener Code, der nur über die E-Mail-Adresse erkannt wurde (sonst ließe sich
  // ausprobieren, welche Adresse zu einem öffentlichen Partner-Code gehört)
  if (bremseIp && (totals.codeUnbekannt || totals.selbstEigen === 'mail')) empfFehlZaehlen(bremseIp);
  // Gutschein, der (inzwischen) nicht mehr gilt — laufende Aktion, Mindestbestellwert unterschritten, aufgebraucht: lieber abbrechen
  // als still ohne Gutschein abrechnen — der Kunde sieht die Meldung in der Kasse und kann den Code entfernen
  if (data.couponCode && totals.couponError) return { status: 400, error: totals.couponError, code: 'gutschein', customer };
  const exp = data.expectedTotal === undefined || data.expectedTotal === null || data.expectedTotal === '' ? NaN : Number(data.expectedTotal);
  if (!Number.isFinite(exp)) {
    return { status: 409, code: 'preis', total: totals.total, customer, error: 'Die Kasse ist nicht mehr aktuell – bitte lade die Seite neu und prüf den Betrag.' };
  }
  if (Math.abs(exp - totals.total) > 0.005) {
    // Kassen-Tab von vor der Versandregel „Freigrenze vor Gutschein/Guthaben“ (cart.js ohne kasseStand 2) bzw. von vor den Set-Preisen
    // (ohne kasseStand 3: rechnet ohne Set-Rabatt) rechnet anders und käme mit „Preise neu laden“ nicht weiter — er muss die Seite neu laden
    const veraltet = !(Number(data.kasseStand) >= 3);
    return { status: 409, code: 'preis', total: totals.total, customer, error: veraltet ? 'Die Kasse ist nicht mehr aktuell – bitte lade die Seite neu und prüf den Betrag.' : `Der Preis hat sich gerade geändert: Gesamt jetzt ${money(totals.total)}. Bitte prüf die Kasse und bestätige noch einmal.` };
  }
  // Lieferzeit der Bestellung (längste Position je nach Farbe) gegen die in der Kasse angezeigte (expectedLieferzeit, § 312d Abs. 1
  // BGB: die Angabe vor der Bestellung wird Vertragsinhalt): Ist sie inzwischen länger (Admin hat eine Farbe geändert, während die Kasse
  // offen war), gibt es 409 statt einer Bestellung mit längerer Lieferzeit als angezeigt. Kassen-Tabs von vor der Lieferzeit je Farbe
  // schicken das Feld nicht — sie zeigen die allgemeine Lieferzeit und müssen bei einer längeren neu laden. Kürzer ist kein Problem.
  const lieferzeit = lieferzeitDerZeilen(totals.lines);
  const lzKasse = typeof data.expectedLieferzeit === 'string' && data.expectedLieferzeit.trim() ? data.expectedLieferzeit.trim().slice(0, 80) : null;
  if (lieferzeitLaenger(lzKasse || lieferzeitText(settings), lieferzeit)) {
    return { status: 409, code: 'lieferzeit', lieferzeit, customer, error: lzKasse
      ? `Die Lieferzeit hat sich gerade geändert: für deine Bestellung jetzt ${lieferzeit}. Bitte prüf die Kasse und bestätige noch einmal.`
      : `Die Lieferzeit für deine Bestellung beträgt inzwischen ${lieferzeit} – bitte lade die Seite neu (dein Warenkorb bleibt erhalten) und bestell dann noch einmal.` };
  }
  // Bezugspreise wie in der Kasse festhalten (Rechnung/Mails) — bei PayPal schon hier in /api/paypal/create, die Garantie behält sie
  return { customer, items, totals: aktionsBezug(totals), lieferzeit };
}
/**
 * Postleitzahl für Kasse und Konto-Adresse → null oder Meldung. Liefergebiet nur Deutschland (Standard, Admin → Shop-Angaben):
 * genau 5 Ziffern, nicht mit 00 — eine 4-stellige ist meist eine ostdeutsche PLZ ohne die führende 0 (Hinweis darauf). Steht dort mehr
 * (z. B. „Deutschland und Österreich“), auch 4 Ziffern. Spiegel im Browser: auth.js plzFehler (derselbe Wortlaut).
 */
function plzFehler(zip) {
  const v = String(zip ?? '').trim();
  const nurDE = /^deutschland$/i.test(String(settings.shop?.liefergebiet || '').trim() || 'Deutschland');
  if (nurDE ? /^(?!00)[0-9]{5}$/.test(v) : /^[0-9]{4,5}$/.test(v)) return null;   // deutsche PLZ beginnen nie mit 00
  if (nurDE && /^[0-9]{4}$/.test(v)) return 'Postleitzahlen in Deutschland haben 5 Ziffern – fehlt vorne eine 0 (z. B. 01067)?';
  return nurDE ? 'Bitte gib deine Postleitzahl mit 5 Ziffern an – wir liefern nach Deutschland.' : 'Bitte gib eine gültige Postleitzahl an (4 oder 5 Ziffern).';
}
/**
 * Automatische Erstattung einer eingezogenen PayPal-Zahlung, zu der die Kasse keine Bestellung anlegen konnte.
 * Idempotent über die PayPal-Request-Id (interne Kennung, Präfix bleibt). → { erstattet, fehler? } — Ergebnis steht im Capture-Speicher.
 */
async function paypalKasseErstatten(id, cap, grund) {
  if (cap.erstattet) return { erstattet: true };
  try {
    if (!paypalEnabled() || !settings.paypal?.secret) throw new Error('PayPal-Zugangsdaten fehlen');
    const token = await paypalToken();
    const hdr = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const r = await paypalFetch(`/v2/checkout/orders/${id}`, { headers: hdr });
    const j = r.ok ? await r.json() : null;
    const capId = j?.purchase_units?.[0]?.payments?.captures?.[0]?.id;
    if (!capId) throw new Error(`Zahlungseinzug zu ${id} bei PayPal nicht gefunden (HTTP ${r.status})`);
    const rr = await paypalFetch(`/v2/payments/captures/${capId}/refund`, {
      method: 'POST',
      headers: { ...hdr, 'PayPal-Request-Id': `ovju-kasse-${id}` },
      body: JSON.stringify({ note_to_payer: 'Deine Bestellung konnte nicht angelegt werden – die Zahlung wird vollständig erstattet.' }),
    });
    const rj = await rr.json().catch(() => ({}));
    if (!rr.ok || !['COMPLETED', 'PENDING'].includes(rj.status)) throw new Error(rj.details?.[0]?.description || rj.message || `PayPal antwortet mit HTTP ${rr.status}`);
    cap.erstattet = { at: new Date().toISOString(), refundId: String(rj.id || ''), status: rj.status, grund };
    delete cap.problem;
    console.warn(`↩️  PayPal ${id}: Kasse abgelehnt (${grund}) – ${cap.amount} ${cap.currency} automatisch erstattet`);
    return { erstattet: true };
  } catch (err) {
    cap.problem = { at: new Date().toISOString(), grund, fehler: String(err?.message || err) };
    console.error(`⚠️  PayPal ${id}: Kasse abgelehnt (${grund}) – automatische Erstattung fehlgeschlagen: ${cap.problem.fehler}`);
    return { erstattet: false, fehler: cap.problem.fehler };
  } finally {
    await saveCaptures().catch((e) => console.error('paypal-captures.json konnte nicht gespeichert werden:', e?.message || e));
  }
}
/** Checkout lehnt nach eingezogener PayPal-Zahlung ab: erstatten, den Shop informieren, der Kundschaft ehrlich sagen, was passiert */
async function kasseAbgelehntNachZahlung(res, id, cap, status, body, kunde) {
  const grund = String(body.error || 'Bestellung abgelehnt');
  const r = await paypalKasseErstatten(id, cap, grund);
  try {   // Meldung an den Shop — unabhängig von „Kopie an den Shop“, hier geht es um Geld
    const admins = adminEmpfaenger();
    if (admins.length) {
      const m = adminPaypalKasse({ p: { id, amount: cap.amount, currency: cap.currency, capturedAt: cap.capturedAt, grund, erstattet: r.erstattet, fehler: r.fehler, customer: { name: kunde?.name, email: kunde?.email } }, settings, baseUrl: baseUrlFor(settings) });
      await mailer.queue({ to: admins, replyTo: antwortAn(kunde?.email), subject: m.subject, text: m.text, html: m.html, kind: 'admin-paypal', ref: id });
    }
  } catch (err) { console.error(`PayPal ${id}: Meldung an den Shop fehlgeschlagen:`, err?.message || err); }
  const zusatz = r.erstattet
    ? ' Deine PayPal-Zahlung haben wir deshalb automatisch erstattet – das Geld ist in wenigen Tagen wieder bei dir.'
    : ' Deine PayPal-Zahlung ist bei uns eingegangen – wir melden uns bei dir und erstatten sie.';
  return send(res, status, { ...body, error: `${grund}${zusatz}`, bezahlt: true, erstattet: r.erstattet });
}
/**
 * Checkout mit einer PayPal-Zahlung, die schon einer Bestellung gehört → dieselbe Antwort wie beim ersten Mal, wenn es diese Kasse
 * ist (Bestellung mit dieser Zahlung, noch nicht abgeschlossen/storniert, gleiche E-Mail-Adresse) — sonst null (→ 400 wie bisher)
 */
async function paypalKasseWieder(orderId, ppId, email) {
  let o;
  try { o = await readOrder(orderId); } catch { return null; }
  if (!email || o.paypalOrderId !== ppId || o.completedAt || o.status === 'storniert' || !o.accessKey || String(o.customer?.email || '').toLowerCase() !== email) return null;
  console.warn(`↩️  PayPal ${ppId}: Checkout wiederholt (Antwort ging verloren) – offene Kasse ${o.orderId} geht weiter`);
  return { ok: true, orderId: o.orderId, accessKey: o.accessKey, itemCount: o.lines.length, total: o.total, wiederholt: true };
}
/** Admin-Hinweise: eingezogene PayPal-Zahlungen der letzten 30 Tage ohne Bestellung und ohne Erstattung (älter als 15 Minuten) */
function paypalHinweise(now = Date.now()) {
  return [
    ...Object.entries(paypalCaptures)
      .filter(([, c]) => c && !c.usedBy && !c.erstattet && Number.isFinite(Date.parse(c.capturedAt)) && now - Date.parse(c.capturedAt) > 15 * 60e3 && now - Date.parse(c.capturedAt) < 30 * TAG_MS)
      .map(([id, c]) => `PayPal-Zahlung ${id} über ${c.amount} ${c.currency} vom ${dateDE(c.capturedAt)}${paypalCaptureAusstehend(c) ? ' (bei PayPal noch in Prüfung)' : ''} gehört zu keiner Bestellung${c.problem ? ` (automatische Erstattung fehlgeschlagen: ${c.problem.fehler})` : ''} – bitte in PayPal prüfen und erstatten.`),
    // Einzug unklar geblieben bzw. durch einen Neustart unterbrochen (noch nicht geklärt): ob das Geld da ist, weiß nur PayPal — der
    // Admin bietet dazu „Bei PayPal prüfen“ an (paypalHinweisIds, /api/admin/paypal-pruefen)
    ...paypalHinweisIds(now).map((id) => {
      const u = paypalUnklar.get(id);
      return `PayPal-Zahlung ${id} über ${u.betrag} ${u.waehrung}${u.kunde.email ? ` (${u.kunde.email})` : ''} vom ${dateDE(u.seit)}: ${u.laeuft ? 'Einzug durch einen Neustart des Shops unterbrochen' : 'Einzug unklar – PayPal hat nicht eindeutig geantwortet'}. Bitte in deinem PayPal-Konto nachsehen; ist sie dort abgebucht, aber ohne Bestellung, bitte erstatten oder der Kundschaft schreiben.`;
    }),
  ];
}
/** IDs der ungeklärten Einzüge für den Admin-Hinweis — nicht ein Einzug, der gerade läuft (Vermerk laeuft im selben Prozess) */
const paypalHinweisIds = (now = Date.now()) => [...paypalUnklar].filter(([id, u]) => !paypalCaptures[id] && !(u.laeuft && paypalEinzug.has(id)) && now - Date.parse(u.seit) < PAYPAL_UNKLAR_MS).map(([id]) => id);

// ---------------------------------------------------------------------------
// Reklamation / Rückversand / Gutschrift (order.reklamation) — Endpoint POST /api/admin/reklamation
//   { status: offen|ruecksendung|eingegangen|erledigt|abgelehnt, art: nachdruck|gutschein|ueberweisung|paypal,
//     grund, betrag, ruecksendung, iban?, gutschriftNo?, gutscheinCode?, refundId?, note?, createdAt, updatedAt, resolvedAt? }
// ---------------------------------------------------------------------------
const REKLA_ACTIONS = ['anlegen', 'eingegangen', 'erledigen', 'ablehnen', 'zuruecknehmen'];
const REKLA_OPEN = ['offen', 'ruecksendung', 'eingegangen'];   // noch in Bearbeitung
// Welche Kundenmail-Phase zu welchem Reklamationsstatus gehört (Admin-Vorschau/-Versand; Spiegel von reklaPhase() im Admin-UI)
const REKLA_PHASE_OF = { offen: 'angelegt', ruecksendung: 'angelegt', eingegangen: 'eingegangen', erledigt: 'erledigt', abgelehnt: 'abgelehnt' };
/** IBAN-Prüfziffer (ISO 13616, mod 97) — nur für Hinweise; gespeichert wird auch eine IBAN mit falscher Prüfziffer (Testdaten) */
function ibanPruefzifferOk(iban) {
  const c = String(iban || '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(c)) return false;
  let rest = 0;
  for (const ch of c.slice(4) + c.slice(0, 4)) {
    const v = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const d of v) rest = (rest * 10 + Number(d)) % 97;
  }
  return rest === 1;
}
/** IBAN-Eingabe: nur A–Z/0–9 (Leerzeichen erlaubt), 15–34 Zeichen → Vierergruppen; '' bei leer, null bei ungültig */
function cleanIban(raw) {
  const s = String(raw ?? '').toUpperCase().trim();
  if (!s) return '';
  if (!/^[A-Z0-9 ]+$/.test(s)) return null;
  const compact = s.replace(/ /g, '');
  if (compact.length < 15 || compact.length > 34 || !/^[A-Z]{2}[0-9]{2}/.test(compact)) return null;
  return compact.replace(/(.{4})/g, '$1 ').trim();
}
/** Freitext aus dem Admin: Steuerzeichen raus, Länge begrenzen */
const clipText = (v, n) => String(v ?? '').replace(/[\x00-\x08\x0b-\x1f\x7f]+/g, ' ').trim().slice(0, n);
/**
 * Eindeutiger Guthaben-Code GH-XXXX-XXXX (ohne verwechselbare Zeichen), geprüft gegen settings.coupons — „GH“ statt früher „GS“,
 * damit er nicht wie eine Gutschrift-/Stornonummer (GS-2026-0003) aussieht; ältere GS-Codes bleiben gültig
 */
function newCouponCode() {
  const taken = new Set((settings.coupons || []).map((c) => String(c?.code || '').trim().toUpperCase()));
  for (;;) {
    let c = 'GH-';
    for (let i = 0; i < 8; i++) c += (i === 4 ? '-' : '') + CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    if (!taken.has(c)) return c;
  }
}
/** Erstatteter Betrag einer Bestellung (erledigte Gutschrift/Erstattung, kein Nachdruck) — für Umsatz-KPIs */
const refundAmount = (o) => (o?.reklamation?.status === 'erledigt' && o.reklamation.art !== 'nachdruck' ? euro(o.reklamation.betrag) : 0);
/** Kundenansicht (Konto): ohne IBAN, Grund und interne Notiz */
const publicRekla = (r) => (r && typeof r === 'object' ? {
  status: r.status, art: r.art, betrag: euro(r.betrag), gutscheinCode: r.gutscheinCode || '', gutschriftNo: r.gutschriftNo || '',
  createdAt: r.createdAt || null, resolvedAt: r.resolvedAt || null,
} : null);

// ---------------------------------------------------------------------------
// Widerruf (data/widerrufe.json) — elektronische Widerrufsfunktion „Vertrag widerrufen“ (Seite /widerruf#widerrufen)
//   POST /api/widerruf { orderId?, name, email, nachricht? } → { ok, ref: 'WR-YYMMDD-XXXX', at }
//   Jede Erklärung wird gespeichert, per Mail bestätigt (Inhalt, Datum + Uhrzeit des Eingangs, Referenz) und dem Shop
//   gemeldet. Passen Bestellnummer und E-Mail zusammen, landet der Eingang zusätzlich in der Bestellung
//   (order.widerrufe + Historie). Die Antwort ist immer gleich — sie verrät nichts über fremde Bestellungen.
//   Admin: GET /api/admin/widerrufe (neueste zuerst) · POST /api/admin/widerruf-status { ref, status, notiz }
//   Eintrag: { ref, at, orderId, name, email, nachricht, orderMatched, status: 'offen'|'erledigt', notiz }
// ---------------------------------------------------------------------------
const WIDERRUF_FILE = path.join(DATA, 'widerrufe.json');
const WIDERRUF_STATUS = ['offen', 'erledigt'];
const WIDERRUF_REF_RE = /^WR-\d{6}-[A-F0-9]{4}$/;
const WIDERRUF_IP_MAX = 10;   // wie „Passwort vergessen“ je IP: 10 Erklärungen in 15 Minuten
/** widerrufe.json lesen — fehlt die Datei: []; ist sie unlesbar, wird sie beiseitegelegt (nichts geht verloren) und neu begonnen */
async function readWiderrufe() {
  let raw;
  try { raw = await readFile(WIDERRUF_FILE, 'utf8'); } catch (err) { if (err.code === 'ENOENT') return []; throw err; }
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) throw new Error('keine Liste');
    return list.filter((w) => w && typeof w === 'object');
  } catch (err) {
    const backup = `${WIDERRUF_FILE}.defekt-${Date.now()}`;
    await rename(WIDERRUF_FILE, backup);
    console.error(`⚠️  widerrufe.json unlesbar (${err.message}) – gesichert als ${path.basename(backup)}, neue Liste begonnen`);
    return [];
  }
}
// Zugriffe auf widerrufe.json nacheinander (wie lockOrder): fn(liste) → { result, changed } — bei changed wird atomar geschrieben
let widerrufChain = Promise.resolve();
function withWiderrufe(fn) {
  const run = widerrufChain.then(async () => {
    const list = await readWiderrufe();
    const out = (await fn(list)) || {};
    if (out.changed) await writeFileAtomic(WIDERRUF_FILE, JSON.stringify(list, null, 2));
    return out.result;
  });
  widerrufChain = run.catch(() => {});
  return run;
}
/** Neue Referenz WR-YYMMDD-XXXX (eindeutig in der Liste) */
function newWiderrufRef(list) {
  const taken = new Set(list.map((w) => w.ref));
  for (;;) {
    const ref = `WR-${stampYYMMDD()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    if (!taken.has(ref)) return ref;
  }
}

// ---------------------------------------------------------------------------
// Anfragen (data/anfragen.json) — „Farbe anfragen“ (Farbe nur auf Anfrage) und „Individuelles Angebot“ aus dem Shop
//   POST /api/anfrage { anlass: 'farbe'|'angebot'|'uhren', farbe?: Farb-ID (nicht bei uhren), name, email, nachricht, benachrichtigen?, code?: Design-Code,
//        website: '' (Falle für Bots) } → { ok, id, antwortVon }
//   Jede Anfrage geht als Meldung an den Shop (adminTo, sonst Firmen-Adresse; Reply-To = Kundin, Auto-Submitted wie alle automatischen
//   Mails) und landet in der Anfrageliste im Admin. Bewusst KEINE Mail an die angegebene Adresse — sonst könnte jeder über das
//   Formular beliebigen Adressen Mails schicken; die Kundin bekommt die Antwort von Hand (von der Antwortadresse, antwortVon).
//   Ist das Fallen-Feld gefüllt, antwortet der Server wie bei Erfolg, speichert und meldet aber nichts.
//   Admin: GET /api/admin/anfragen (neueste zuerst) · POST /api/admin/anfrage-status { id, status: 'offen'|'erledigt' }
//          POST /api/admin/anfrage-loeschen { id }
//   Eintrag: { id: 'AF-YYMMDD-XXXX', at, anlass, farbe: { id, name } | null, name, email, nachricht, benachrichtigen, code, status, erledigtAt }
//   Aufbewahrung (Datenschutzerklärung): höchstens 1000 Einträge (die ältesten fallen weg), älter als 12 Monate → beim Start und
//   täglich gelöscht; erledigte und nicht mehr gebrauchte löscht der Admin selbst.
// ---------------------------------------------------------------------------
const ANFRAGE_FILE = path.join(DATA, 'anfragen.json');
const ANFRAGE_MAX = 1000;
const ANFRAGE_MONATE = seitenLib.ANFRAGE_MONATE;   // 12 — dieselbe Zahl nennt /uhren („bis zu 12 Monate“)
const ANFRAGE_IP_MAX = 5;      // Anfragen je Anschluss (IP, IPv6-/64) und Stunde
const ANFRAGE_48_MAX = 10;     // Anfragen je IPv6-/48 und Stunde — ein einzelner Anschluss mit vielen /64-Netzen schöpft die Gesamtgrenze nicht allein aus
const ANFRAGE_ALLE_MAX = 50;   // Anfragen insgesamt je Stunde — eine verteilte Flut füllt weder Postfach noch Mailserver
const ANFRAGE_ANLAESSE = ['farbe', 'angebot', 'uhren'];   // uhren: „Gib mir Bescheid“ von der Seite /uhren (Coming soon) — ohne Farbe, ohne Design-Code
const ANFRAGE_STATUS = ['offen', 'erledigt'];
const ANFRAGE_ID_RE = /^AF-\d{6}-[A-F0-9]{4}$/;
const ANFRAGE_NACHRICHT_MAX = 3000;
/** anfragen.json lesen — fehlt die Datei: []; ist sie unlesbar, wird sie beiseitegelegt (wie widerrufe.json) und neu begonnen */
async function readAnfragen() {
  let raw;
  try { raw = await readFile(ANFRAGE_FILE, 'utf8'); } catch (err) { if (err.code === 'ENOENT') return []; throw err; }
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) throw new Error('keine Liste');
    return list.filter((a) => a && typeof a === 'object');
  } catch (err) {
    const backup = `${ANFRAGE_FILE}.defekt-${Date.now()}`;
    await rename(ANFRAGE_FILE, backup);
    console.error(`⚠️  anfragen.json unlesbar (${err.message}) – gesichert als ${path.basename(backup)}, neue Liste begonnen`);
    return [];
  }
}
// Zugriffe nacheinander: fn(liste) → { result, changed } — bei changed atomar geschrieben
let anfrageChain = Promise.resolve();
function withAnfragen(fn) {
  const run = anfrageChain.then(async () => {
    const list = await readAnfragen();
    const out = (await fn(list)) || {};
    if (out.changed) await writeFileAtomic(ANFRAGE_FILE, JSON.stringify(list, null, 2));
    return out.result;
  });
  anfrageChain = run.catch(() => {});
  return run;
}
/** Grenze der Aufbewahrung: jetzt minus 12 Monate */
const anfrageFrist = (now = new Date()) => { const d = new Date(now); d.setUTCMonth(d.getUTCMonth() - ANFRAGE_MONATE); return d.getTime(); };
/** Einträge älter als 12 Monate löschen (Start, täglich) */
async function anfragenAufraeumen() {
  const grenze = anfrageFrist();
  const weg = await withAnfragen((list) => {
    const vorher = list.length;
    const bleibt = list.filter((a) => !(Date.parse(a.at || '') < grenze));
    if (bleibt.length === vorher) return { result: 0 };
    list.splice(0, list.length, ...bleibt);
    return { changed: true, result: vorher - bleibt.length };
  });
  if (weg) console.log(`🧹 ${weg} Anfrage(n) älter als ${ANFRAGE_MONATE} Monate gelöscht`);
}
/** Neue Kennung AF-YYMMDD-XXXX (eindeutig in der Liste) */
function newAnfrageId(list) {
  const taken = new Set(list.map((a) => a.id));
  for (;;) {
    const id = `AF-${stampYYMMDD()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    if (!taken.has(id)) return id;
  }
}
/** Antwortadresse für Anfragen: Reply-To der Shop-Mails, sonst Firmen-E-Mail ('' ohne beides) — /api/pricing → kontakt, Erfolgsmeldung */
function anfrageAntwortAdresse() {
  const r = String(mailSettings(settings.mail).replyTo || '').trim().toLowerCase();
  if (isEmail(r)) return r;
  const co = String(settings.company?.email || '').trim().toLowerCase();
  return isEmail(co) ? co : '';
}
/**
 * Anfrage aus dem Shop prüfen → { anfrage } oder { error } (→ 400). Name 2–80 Zeichen ohne < >, E-Mail wie in der Kasse (isEmail, vor dem
 * @ nur ASCII — die Adresse steht im Reply-To), Nachricht 1–3000 Zeichen (Zeilenumbrüche bleiben), Farbe muss es geben (bei „farbe“
 * Pflicht; schrift = es geht um die Schriftfarbe einer Farbschrift), Design-Code nur in Normalform und nur, wenn es ihn gibt (sonst
 * entfällt er). Name und Nachricht wie die Kundendaten der Kasse ohne Steuer- und unsichtbare Formatzeichen (Cc/Cf: Null-Breiten-,
 * Bidi-Zeichen …) — die Mindestlänge zählt erst danach, die Höchstlänge vor jedem Kürzen (zu lang → 400, nie still gekürzt).
 */
function anfrageAus(body) {
  const anlass = ANFRAGE_ANLAESSE.includes(body.anlass) ? body.anlass : null;
  if (!anlass) return { error: 'Unbekannter Anlass – bitte lade die Seite neu.' };
  const n = kontoName(typeof body.name === 'string' ? ohneFormatzeichen(body.name).replace(/[\x80-\x9f\u2028\u2029]+/g, ' ') : '');
  if (n.error) return { error: n.error, feld: 'name' };
  const email = (typeof body.email === 'string' ? body.email : '').trim().toLowerCase();
  if (email.length > 254 || !isEmail(email)) return { error: 'Bitte gib eine gültige E-Mail-Adresse an – dorthin bekommst du unsere Antwort.', feld: 'email' };
  const lokal = emailLokalFehler(email);
  if (lokal) return { error: lokal, feld: 'email' };
  // Der Text ist durch readJson (16 KB) begrenzt — gezählt wird der ganze, bereinigte Text (Zeichen = Unicode-Codepunkte)
  const roh = typeof body.nachricht === 'string' ? body.nachricht : '';
  const nachricht = ohneFormatzeichen(roh).replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]+/g, ' ').replace(/[^\S\n]+$/gm, '').trim();
  if (!nachricht) return { error: 'Bitte schreib uns kurz, was du dir wünschst.', feld: 'nachricht' };
  if ([...nachricht].length > ANFRAGE_NACHRICHT_MAX) return { error: `Die Nachricht ist zu lang (höchstens ${ANFRAGE_NACHRICHT_MAX} Zeichen).`, feld: 'nachricht' };
  let farbe = null;
  const fid = anlass !== 'uhren' && typeof body.farbe === 'string' ? body.farbe.trim().slice(0, 60) : '';
  if (fid) {
    const c = (settings.colors || []).find((x) => x?.id === fid && x.active !== false);
    if (!c) return { error: 'Diese Farbe gibt es im Shop nicht (mehr) – bitte lade die Seite neu.' };
    farbe = { id: c.id, name: String(c.name || ''), ...(anlass === 'farbe' && body.schrift === true ? { schrift: true } : {}) };
  } else if (anlass === 'farbe') return { error: 'Welche Farbe möchtest du anfragen? Bitte lade die Seite neu.' };
  const code = typeof body.code === 'string' ? normalizeCode(body.code.slice(0, 40)) : '';
  return {
    anfrage: {
      anlass, farbe, name: n.name, email, nachricht,
      benachrichtigen: anlass === 'farbe' && body.benachrichtigen === true,
      code: anlass !== 'uhren' && /^[A-Z0-9]{4,20}$/.test(code) && designs[code] ? code : null,
    },
  };
}

// ---------------------------------------------------------------------------
// Empfehlungsprogramm „Empfehlen & verdienen“ (Regeln: lib/empfehlung.js, Bedingungen: /mitmachen). Zwei Stufen: Angemeldete Konten mit
// bestätigter E-Mail-Adresse nehmen teil (user.empfehlung) und bekommen Provision auf eigene Galerie-Entwürfe; jede Teilnahme hat einen
// Code als Kennung. Als persönlicher Link <Shop>/?ref=CODE und als Code im Gutscheinfeld der Kasse gilt er nur, wenn der Inhaber die
// Person freigeschaltet hat (user.empfehlung.partner, Admin → Empfehlungen/Kunden) oder „Empfehlungslink für alle“ an ist
// (empf.linkErlaubt). Freigeschaltete können einen eigenen Code („MIA10“) und einen Rabatt für Bestellende haben: Der Code im
// Gutscheinfeld wirkt dann wie ein %-Gutschein (computeTotals, order.coupon.empfehlung) und ordnet die Bestellung zu; mit Rabatt 0 ordnet
// er nur zu. Ein ?ref-Link merkt sich im Browser mit dem Warenkorb (public/js/empfehlung.js) und geht mit der Kasse mit —
// empfehlungAusKasse prüft ihn hier erneut (order.empfehlung). Codes sind eindeutig über alle aktuellen und alten Empfehlungscodes, die
// Prüfsummen der Codes gelöschter Konten (data/empfehlung-codes-alt.json) und alle Gutschein-/Guthaben-Codes (codeVergeben).
// Beim Abschluss der Kasse hält provisionenFesthalten Satz und Grundlage je Position fest (order.provisionen); ein Galerie-Entwurf
// (line.galerie.ownerUserId, gesetzt vom Galerie-Teil) geht dabei vor dem Link. Der Status jeder Provision folgt der Bestellung
// (lib/empfehlung.js provisionStatus). Auszahlungen: data/auszahlungen.json (atomar, nacheinander, in mitAuszahlungen); IBAN bzw.
// PayPal-Adresse nur in der Anforderung, ZIEL_LOESCHEN_TAGE nach der Auszahlung gelöscht. Programm aus (settings.empfehlung.aktiv):
// keine neuen Provisionen, kein ?ref, keine neue Teilnahme — gespeicherte Daten bleiben, und wer schon Provision hat, sieht sie im Konto
// weiter und kann sie sich auszahlen lassen (/mitmachen § 5). Der Admin kann Auszahlungen auch selbst anlegen (gesperrte Teilnehmer,
// gelöschte Konten — deren Provisionen zeigt er unter „Konto gelöscht“).
// ---------------------------------------------------------------------------
const AUSZAHLUNG_FILE = path.join(DATA, 'auszahlungen.json');
const AUSZAHLUNG_ID_RE = /^AZ-\d{6}-[A-F0-9]{4}$/;
const EMPF_PRUEF_IP_MAX = 300;       // Code-Prüfungen (?ref, GET /api/empfehlung/<CODE>) je IP und Stunde — großzügig, weil viele Handys
                                     // hinter einer Mobilfunk-IP stecken; der Browser prüft einen gemerkten Code höchstens einmal am Tag nach
// Bremse gegen Code-Raten (merkfähige Partner-Codes wie „MIA10“, Gutscheine aus Wörtern wie „OSTERN10“): UNGÜLTIGE Codes je IP
// (IPv6: /64) und Stunde — gemeinsam für die Prüfroute, ?ref an Teilen-/Ersteller-Seiten, /api/quote, /api/checkout und
// /api/paypal/create, auch bei ausgeschaltetem Programm (dann ist jeder Code ohne aktiven Gutschein ungültig). Darüber: Prüfroute 429,
// Teilen-Seiten prüfen ?ref nicht mehr (es gilt die Erstellerin), die Kasse wertet gar keinen Code mehr aus (Meldung „Zu viele
// ungültige Codes …“, auch für gültige Gutscheine — sonst ginge das Raten über die Gutscheine weiter). Zusätzlich je IPv6-/48 und
// insgesamt (verteiltes Raten): Ist die Gesamtgrenze erreicht, steht eine Warnung im Protokoll, und jede IP hat nur noch
// EMPF_FEHL_IP_KNAPP. Gültige Codes zählen nie.
const EMPF_FEHL_IP_MAX = 60;
const EMPF_FEHL_48_MAX = 120;
const EMPF_FEHL_ALLE_MAX = 3000;
const EMPF_FEHL_IP_KNAPP = 10;
const EMPF_KONTO_IP_MAX = 10;        // Teilnahme starten/beenden/zustimmen je IP und Stunde
const EMPF_AUSZAHLUNG_MAX = 3;       // Auszahlungs-Anforderungen je Konto und Tag
const EMPF_AUSZAHLUNG_IP_MAX = 10;   // … und je IP und Stunde
let auszahlungen = [];
/** Beim Start: data/auszahlungen.json (fehlt → leer; unlesbar → Startabbruch wie users.json, es geht um Geld) */
function loadAuszahlungen() {
  auszahlungen = ladeDatei(AUSZAHLUNG_FILE, { pruefe: (v) => { if (!Array.isArray(v)) throw new Error('keine Liste'); return v.filter((a) => a && typeof a === 'object'); } }) || [];
  empfSperrenGeloescht = ladeDatei(EMPF_SPERREN_FILE, { pruefe: (v) => { if (!Array.isArray(v)) throw new Error('keine Liste'); return v.filter((x) => x && typeof x.userId === 'string'); }, beiseite: true }) || [];
  loadEmpfCodesAlt();
}
// Gesperrte Teilnehmer, deren Konto danach gelöscht wurde: [{ userId, code, gesperrtAt, geloeschtAt }] — ohne Namen und E-Mail-Adresse.
// So zeigt der Admin an der Zeile „Konto gelöscht“ weiter, dass Provision aus einem Verstoß dabei sein kann (vor einer Auszahlung auf
// Nachricht prüfen). Fehlt die Datei, ist sie leer; eine beschädigte wird beiseitegelegt (es geht nur um den Hinweis).
const EMPF_SPERREN_FILE = path.join(DATA, 'empfehlung-sperren.json');
let empfSperrenGeloescht = [];
const saveEmpfSperren = speicherKette(EMPF_SPERREN_FILE, () => JSON.stringify(empfSperrenGeloescht, null, 2));
/** Konto wird gelöscht (kontoLoeschen): war die Teilnahme gesperrt, die Sperre ohne Kontodaten vermerken */
async function empfSperreMerken(u) {
  const e = u?.empfehlung;
  if (!e || typeof e !== 'object' || e.gesperrt !== true || empfSperrenGeloescht.some((x) => x.userId === u.id)) return;
  empfSperrenGeloescht.push({ userId: u.id, code: String(e.code || ''), gesperrtAt: e.gesperrtAt || null, geloeschtAt: new Date().toISOString() });
  await saveEmpfSperren();
}
// Codes, die nie neu vergeben werden dürfen, ohne lesbare Daten: Codes gelöschter Konten (aktuell + alte) und frühere Codes über
// ALTE_CODES_MAX hinaus — als HMAC-SHA-256 der Normalform mit einem zufälligen Schlüssel aus derselben Datei (kurze Codes wie „MIA10“
// ließen sich aus einer einfachen Prüfsumme sofort zurückrechnen). data/empfehlung-codes-alt.json = { schluessel, hashes: [...] };
// fehlt → leer (der Schlüssel entsteht beim ersten Eintrag); beschädigt → beiseite, Warnung, neu begonnen (Eindeutigkeit dann nur über
// vorhandene Konten und Gutscheine). Atomar über speicherKette, in der täglichen Sicherung mit data/.
const EMPF_CODES_ALT_FILE = path.join(DATA, 'empfehlung-codes-alt.json');
let empfCodesAlt = { schluessel: '', hashes: new Set() };
const saveEmpfCodesAlt = speicherKette(EMPF_CODES_ALT_FILE, () => JSON.stringify({ schluessel: empfCodesAlt.schluessel, hashes: [...empfCodesAlt.hashes] }, null, 2));
function loadEmpfCodesAlt() {
  const da = existsSync(EMPF_CODES_ALT_FILE);
  const v = ladeDatei(EMPF_CODES_ALT_FILE, { beiseite: true, pruefe: (x) => {
    if (!x || typeof x !== 'object' || Array.isArray(x) || !Array.isArray(x.hashes) || typeof x.schluessel !== 'string' || (x.hashes.length && x.schluessel.length < 16)) throw new Error('kein gültiger Inhalt');
    return x;
  } });
  empfCodesAlt = v ? { schluessel: v.schluessel, hashes: new Set(v.hashes.filter((h) => typeof h === 'string' && /^[0-9a-f]{64}$/.test(h))) } : { schluessel: '', hashes: new Set() };
  if (!v && da) console.warn('⚠️  Empfehlungsprogramm: Prüfsummen der Codes gelöschter Konten unbekannt – Eindeutigkeit neuer Codes nur über vorhandene Konten und Gutscheine');
}
const empfCodeHash = (k) => crypto.createHmac('sha256', empfCodesAlt.schluessel).update(`empfehlungscode|${k}`).digest('hex');
/** Codes für immer sperren (gelöschtes Konto, Überlauf der alten Codes) — nur als Prüfsumme; speichert im Hintergrund */
function empfCodesSperren(codes) {
  const neu = [...new Set((codes || []).map((c) => empf.codeSchluessel(c)).filter((k) => k.length >= empf.CODE_MIN))];
  if (!neu.length) return Promise.resolve();
  if (!empfCodesAlt.schluessel) empfCodesAlt.schluessel = crypto.randomBytes(32).toString('base64url');
  for (const k of neu) empfCodesAlt.hashes.add(empfCodeHash(k));
  return saveEmpfCodesAlt();
}
const empfCodeGesperrt = (k) => !!empfCodesAlt.schluessel && empfCodesAlt.hashes.has(empfCodeHash(k));
/** Früheren Code an der Teilnahme vermerken (nie neu vergeben) — über ALTE_CODES_MAX hinaus als Prüfsumme */
function alteCodeDazu(e, code) {
  const c = empf.codeNorm(code);
  if (!c) return;
  const liste = (Array.isArray(e.alteCodes) ? e.alteCodes : []).filter((x) => x !== c);
  liste.push(c);
  if (liste.length > empf.ALTE_CODES_MAX) empfCodesSperren(liste.splice(0, liste.length - empf.ALTE_CODES_MAX)).catch(speicherFehler('empfehlung-codes-alt.json'));
  e.alteCodes = liste;
}
const saveAuszahlungen = speicherKette(AUSZAHLUNG_FILE, () => JSON.stringify(auszahlungen, null, 2));
// Änderungen an den Auszahlungen nacheinander (Anforderung prüft den verfügbaren Betrag und legt im selben Schritt an — zwei
// gleichzeitige Anforderungen bekommen den Betrag nicht doppelt): fn() → Ergebnis
let auszahlungKette = Promise.resolve();
function mitAuszahlungen(fn) {
  const run = auszahlungKette.then(() => fn());
  auszahlungKette = run.catch(() => {});
  return run;
}
function newAuszahlungId() {
  const taken = new Set(auszahlungen.map((a) => a.id));
  for (;;) {
    const id = `AZ-${stampYYMMDD()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    if (!taken.has(id)) return id;
  }
}
const empfehlungAktiv = () => settings.empfehlung?.aktiv === true;
/** Teilnahme eines Kontos (user.empfehlung) als einfaches Objekt oder null — ein Array/Text (beschädigte users.json) ist keine Teilnahme */
const teilnahmeVon = (u) => (u && u.empfehlung && typeof u.empfehlung === 'object' && !Array.isArray(u.empfehlung) ? u.empfehlung : null);
/**
 * Teilnehmer, an den Provision gehen kann (auch für den Galerie-Teil): Programm an, Teilnahme aktiv, nicht gesperrt, E-Mail-Adresse
 * bestätigt → { userId, code, alias, prozent (eigener Satz | null), satzLink, satzGalerie, link (persönlicher Link/Code gilt),
 * partner (freigeschaltet), rabatt (für Bestellende, nur freigeschaltet), mitAktion } — sonst null. link: true → nur, wenn der
 * persönliche Link gilt (empf.linkErlaubt: freigeschaltet oder „Link für alle“). Liefert nie Kontodaten.
 * alias ist der öffentliche Anzeigename für Bestellende („Empfohlen von …“) — erst, wenn die Person den Teilnahmebedingungen zugestimmt
 * hat (zustimmungAt); nach einer Freischaltung ohne Teilnahme bis dahin '' (Prüfroute und Kasse zeigen dann nur den Code).
 */
function empfehlerVon(userId, { link = false } = {}) {
  if (!empfehlungAktiv() || !userId) return null;
  const u = users.find((x) => x.id === userId);
  const e = teilnahmeVon(u);
  if (!u || !e || e.aktiv !== true || e.gesperrt === true || !u.emailVerifiedAt || !empf.codeNorm(e.code)) return null;
  const linkOk = empf.linkErlaubt(e, settings.empfehlung);
  if (link && !linkOk) return null;
  const prozent = empf.eigenerSatz(e.prozent);
  const partner = linkOk && !!e.partner;
  return { userId: u.id, code: e.code, alias: e.zustimmungAt ? String(e.alias || '') : '', prozent, satzLink: prozent ?? settings.empfehlung.prozent, satzGalerie: prozent ?? settings.empfehlung.prozentGalerie,
    link: linkOk, partner, rabatt: partner ? empf.kaeuferRabatt(e) : 0, mitAktion: partner ? e.partner.mitAktion === true : false };
}
/** Konto zu einem (aktuellen) Empfehlungscode oder null — Groß-/Kleinschreibung, Leerzeichen und Bindestriche zählen nicht */
function teilnehmerMitCode(roh) {
  const c = empf.codeNorm(roh);
  return c ? users.find((u) => teilnahmeVon(u)?.code === c) || null : null;
}
/**
 * Ist ein Code schon vergeben? → 'gutschein' | 'person' | 'geloescht' | null. Verglichen in der Schlüsselform (groß, ohne Leerzeichen,
 * - und _): alle Gutscheine und Guthaben (auch inaktive), aktuelle und alte Codes anderer Konten (ein alter Link führt nie zu jemand
 * anderem), Prüfsummen gelöschter Konten. Eigene Codes von ausser (Konto-ID) sind frei; gutscheine: false → ohne Gutscheine (Prüfung
 * eines neuen Gutschein-Codes gegen die Empfehlungscodes).
 */
function codeVergeben(roh, { ausser = null, gutscheine = true } = {}) {
  const k = empf.codeSchluessel(roh);
  if (!k) return null;
  if (gutscheine && (settings.coupons || []).some((c) => empf.codeSchluessel(c?.code) === k)) return 'gutschein';
  for (const u of users) {
    const e = u.empfehlung;
    if (!e || typeof e !== 'object' || u.id === ausser) continue;
    if (empf.codeSchluessel(e.code) === k || (Array.isArray(e.alteCodes) && e.alteCodes.some((x) => empf.codeSchluessel(x) === k))) return 'person';
  }
  return empfCodeGesperrt(k) ? 'geloescht' : null;
}
/** Neuer Zufallscode, der nirgends vergeben ist (codeVergeben) */
const neuerEmpfCode = () => empf.neuerCode((c) => !!codeVergeben(c), crypto.randomInt);
// Bremse gegen Code-Raten (EMPF_FEHL_*): gebremst? / einen ungültigen Code zählen
let empfFehlGewarnt = 0;
function empfFehlGebremst(ip) {
  const knapp = rateLimitReached('empf-fehl-alle', EMPF_FEHL_ALLE_MAX, STUNDE_MS);
  const n48 = netz48(ip);
  return rateLimitReached(`empf-fehl:${ip}`, knapp ? EMPF_FEHL_IP_KNAPP : EMPF_FEHL_IP_MAX, STUNDE_MS) || (!!n48 && rateLimitReached(`empf-fehl-48:${n48}`, EMPF_FEHL_48_MAX, STUNDE_MS));
}
function empfFehlZaehlen(ip) {
  forgotLimited(`empf-fehl:${ip}`, EMPF_FEHL_IP_MAX, STUNDE_MS);
  const n48 = netz48(ip);
  if (n48) forgotLimited(`empf-fehl-48:${n48}`, EMPF_FEHL_48_MAX, STUNDE_MS);
  if (forgotLimited('empf-fehl-alle', EMPF_FEHL_ALLE_MAX, STUNDE_MS) && Date.now() - empfFehlGewarnt > STUNDE_MS) {
    empfFehlGewarnt = Date.now();
    console.warn(`⚠️  Code-Raten: über ${EMPF_FEHL_ALLE_MAX} ungültige Gutschein-/Empfehlungscodes in einer Stunde – jemand rät womöglich Codes; je Anschluss jetzt nur noch ${EMPF_FEHL_IP_KNAPP} Fehlversuche`);
  }
}
/**
 * Code aus dem Gutscheinfeld der Kasse → null (kein gültiger Partner-Code) | { eigener: true, code, perMail } | { code, userId, alias,
 * rabatt, mitAktion }. Nur der aktuelle Code einer Person mit gültigem Link (empfehlerVon(id, { link: true })). Eigener Code: gleiches
 * Konto (accountId) oder dieselbe Mailbox (email, empf.mailKern) — perMail: nur über die E-Mail-Adresse erkannt (zählt in der Bremse).
 */
function partnerFuerKasse(roh, { accountId = null, email = null } = {}) {
  if (!empfehlungAktiv() || typeof roh !== 'string') return null;
  const u = teilnehmerMitCode(roh);
  const e = u ? empfehlerVon(u.id, { link: true }) : null;
  if (!e) return null;
  if (accountId && accountId === u.id) return { eigener: true, code: e.code, perMail: false };
  if (String(email || '').trim() && empf.mailKern(email) === empf.mailKern(u.email)) return { eigener: true, code: e.code, perMail: true };
  return { code: e.code, userId: u.id, alias: e.alias, rabatt: e.rabatt, mitAktion: e.mitAktion };
}
/**
 * ?ref-Code aus der Kasse (body.empfehlung) → { code, userId, quelle } für order.empfehlung oder null: Programm an, gültiger Link einer
 * Person (empfehlerVon mit link), nicht der Besteller selbst (angemeldetes Konto oder dieselbe E-Mail-Adresse). Ohne Meldung — eine
 * Bestellung scheitert nie an einem gemerkten Empfehlungscode. quelle: 'link' (Link, Teilen-Link) bzw. 'code' (der Browser hatte den
 * Code im Gutscheinfeld getippt und als Zuordnung gemerkt — Rabatt 0 oder nicht mit der Aktion kombinierbar).
 */
function empfehlungAusKasse(roh, { account = null, customer = null, quelle = 'link' } = {}) {
  if (!empfehlungAktiv() || typeof roh !== 'string') return null;
  const u = teilnehmerMitCode(roh);
  const e = u ? empfehlerVon(u.id, { link: true }) : null;
  if (!e) return null;
  // Selbstempfehlung: gleiches Konto oder dieselbe Mailbox (empf.mailKern: ohne +Zusatz, Gmail ohne Punkte)
  if ((account && account.id === u.id) || (String(customer?.email || '').trim() && empf.mailKern(customer.email) === empf.mailKern(u.email))) return null;
  return { code: e.code, userId: u.id, quelle: quelle === 'code' ? 'code' : 'link' };
}
/**
 * Beim Abschluss der Kasse (handleComplete, vor completedAt): Provisionen fest an der Bestellung (order.provisionen) — Satz und
 * Grundlage von jetzt, spätere Änderungen wirken nur auf neue Bestellungen. Ohne Programm oder ohne Empfehlung/Galerie-Position: nichts.
 * Link-Provision nur, wenn der persönliche Link der Person beim Abschluss noch gilt (Freischaltung beendet → keine).
 */
function provisionenFesthalten(order) {
  const galerie = (order.lines || []).some((l) => l && l.galerie && typeof l.galerie === 'object' && l.galerie.ownerUserId);
  if (!empfehlungAktiv() || (!order.empfehlung && !galerie)) return;
  const empfaenger = (id, art) => {
    const e = empfehlerVon(id, { link: art === 'link' });
    return e ? { userId: e.userId, email: users.find((u) => u.id === id)?.email || '', code: e.code, prozent: e.prozent } : null;
  };
  order.provisionen = empf.provisionenBerechnen(order, { empfaenger, prozentLink: settings.empfehlung.prozent, prozentGalerie: settings.empfehlung.prozentGalerie,
    halteTage: settings.empfehlung.halteTage });   // Haltefrist steht wie Satz und Grundlage ab jetzt fest (/mitmachen § 4, § 10)
}
/** Optionen für Status und Summen (die Haltefrist gilt nur für Einträge ohne eigene — jede neue Provision hält ihre fest) */
const provisionOpts = (now = Date.now()) => ({ halteTage: settings.empfehlung.halteTage, now });
function summenFuer(userId, orders) { return empf.teilnehmerSummen(userId, orders, auszahlungen, provisionOpts()); }
/** Empfehlungslink mit der öffentlichen Shop-Adresse (leer/lokal → Hauptadresse, wie Sitemap und Canonical) */
const empfLink = (code) => `${oeffentlicheAdresse()}/?ref=${encodeURIComponent(code)}`;
/**
 * Bestellung für die Datenauskunft der Bestellerin (kontoExport): Empfehlung nur mit dem Code (den sie selbst geöffnet hat), ohne
 * Konto-ID der empfehlenden Person, ohne Provisionen, Galerie-Positionen ohne Konto-ID des Erstellers — das sind Daten Dritter.
 */
function ohneEmpfehlungDritter(o) {
  if (!o || typeof o !== 'object') return o;
  const { provisionen, empfehlung, ...rest } = o;
  if (empfehlung && typeof empfehlung === 'object') rest.empfehlung = { code: String(empfehlung.code || '') };
  if (Array.isArray(rest.lines)) {
    rest.lines = rest.lines.map((l) => {
      if (!l || typeof l !== 'object' || !l.galerie || typeof l.galerie !== 'object') return l;
      const { ownerUserId, ...galerie } = l.galerie;
      return { ...l, galerie };
    });
  }
  return rest;
}
/** Etwas offen (vorgemerkt, in der Haltefrist, auszahlbar oder angefordert)? */
const summenOffen = (s) => !!s && (s.vorgemerkt + s.wartet + s.verfuegbar + s.angefordert) > 0;
/** Auszahlung für das Konto: ohne IBAN/PayPal-Adresse im Klartext */
const auszahlungFuerKonto = (a) => ({ id: a.id, at: a.at, betrag: a.betrag, art: a.art, status: a.status, zielMaskiert: a.zielMaskiert || '',
  ausgezahltAt: a.ausgezahltAt || null, ausgezahltArt: a.ausgezahltArt || null, guthabenCode: a.status === 'ausgezahlt' ? a.guthabenCode || '' : '' });
/** Code einer Teilnahme lesbar (eigener Code wie gespeichert, Zufallscode „7DY-6VTW“) */
const empfCodeAnzeige = (e) => empf.codeLesbar(e?.code, { eigen: e?.codeEigen === true });
/** Gilt der persönliche Link dieser Teilnahme gerade (Programm an, aktiv, nicht gesperrt, bestätigt, freigeschaltet oder Link für alle)? */
const empfLinkGilt = (u) => !!u?.emailVerifiedAt && empf.linkErlaubt(u.empfehlung, settings.empfehlung);
/**
 * Abschnitt „Empfehlen & verdienen“ im Konto (GET /api/auth/empfehlung): Programm, eigene Teilnahme, Summen je Status, Auszahlungen —
 * nie Daten der Besteller. Programm aus: ohne Teilnahme nur { programm: { aktiv: false } } (der Abschnitt verschwindet); wer schon
 * teilgenommen hat, bekommt Summen und Auszahlungen weiter (ohne Code/Link) — verdiente Provisionen bleiben auszahlbar (/mitmachen § 5).
 * Link und Code nur, wenn der persönliche Link gilt (linkOk: freigeschaltet oder „Link für alle“); sonst nur der Galerie-Teil.
 * Auszahlung erst nach der Zustimmung zu den Teilnahmebedingungen (zustimmung.offen → auszahlung.zustimmungFehlt).
 */
async function kontoEmpfehlung(u) {
  const s = settings.empfehlung;
  const e = teilnahmeVon(u);
  if (!s.aktiv && !e) return { ok: true, programm: { aktiv: false } };
  const programm = s.aktiv
    ? { aktiv: true, prozent: s.prozent, prozentGalerie: s.prozentGalerie, halteTage: s.halteTage, mindestAuszahlung: s.mindestAuszahlung, bedingungen: '/mitmachen', fassung: empf.BEDINGUNGEN_FASSUNG, linkFuerAlle: s.linkFuerAlle === true }
    : { aktiv: false, halteTage: s.halteTage, mindestAuszahlung: s.mindestAuszahlung, bedingungen: '/mitmachen', linkFuerAlle: s.linkFuerAlle === true };
  const out = { ok: true, programm, emailBestaetigt: !!u.emailVerifiedAt, vorschlagAlias: String(u.name || '').trim().split(/\s+/)[0].slice(0, empf.ALIAS_MAX), teilnahme: null };
  if (!e) return out;
  const linkOk = empfLinkGilt(u);
  const eigener = empf.eigenerSatz(e.prozent);
  const summen = summenFuer(u.id, await listOrders());
  const offeneAuszahlung = auszahlungen.some((a) => a.userId === u.id && a.status === 'offen');
  const zugestimmt = !!e.zustimmungAt;
  const p = linkOk && e.partner && typeof e.partner === 'object' ? empf.partnerNorm(e.partner) : null;
  return {
    ...out,
    teilnahme: {
      aktiv: e.aktiv === true, gesperrt: e.gesperrt === true, alias: String(e.alias || ''), beigetretenAt: e.beigetretenAt || null, beendetAt: e.beendetAt || null,
      linkOk, code: linkOk ? e.code : null, codeAnzeige: linkOk ? empfCodeAnzeige(e) : null, link: linkOk ? empfLink(e.code) : null,
      partner: p ? { seit: p.seit, rabatt: p.rabatt, mitAktion: p.mitAktion } : null,
      zustimmung: { offen: !zugestimmt, at: e.zustimmungAt || null, fassung: String(e.bedingungenFassung || ''), aktuell: empf.BEDINGUNGEN_FASSUNG },
      satz: eigener ?? s.prozent, satzGalerie: eigener ?? s.prozentGalerie,
      kennung: String(e.code || ''),   // eigener (letzter) Code — nur zum Nachweis, etwa für eine Auszahlung nach dem Löschen des Kontos
    },
    summen,
    auszahlung: { moeglich: zugestimmt && e.gesperrt !== true && !offeneAuszahlung && summen.verfuegbar > 0 && summen.verfuegbar + 0.005 >= s.mindestAuszahlung, offen: offeneAuszahlung, zustimmungFehlt: !zugestimmt },
    auszahlungen: auszahlungen.filter((a) => a.userId === u.id).sort((a, b) => String(b.at).localeCompare(String(a.at))).map(auszahlungFuerKonto),
  };
}
/** Freischaltung für den Admin (alle Felder, auch wer) oder null */
const partnerFuerAdmin = (e) => (e && e.partner && typeof e.partner === 'object' ? empf.partnerNorm(e.partner) : null);
/** Bereich „Empfehlungen“ im Admin: Einstellungen, Teilnehmer mit Summen, Auszahlungen (mit vollständigem Ziel), Provisionen je Bestellung */
async function adminEmpfehlung({ inhaber = true } = {}) {
  const orders = await listOrders();
  const opts = provisionOpts();
  const teilnehmer = users.filter((u) => teilnahmeVon(u)).map((u) => {
    const e = u.empfehlung, linkGueltig = empfLinkGilt(u);
    return {
      userId: u.id, name: u.name, email: u.email, emailVerified: !!u.emailVerifiedAt, code: e.code || '', codeEigen: e.codeEigen === true, codeAnzeige: empfCodeAnzeige(e),
      alias: e.alias || '', aktiv: e.aktiv === true, gesperrt: e.gesperrt === true, prozent: empf.eigenerSatz(e.prozent),
      beigetretenAt: e.beigetretenAt || null, beendetAt: e.beendetAt || null, bedingungenFassung: e.bedingungenFassung || '', zustimmungAt: e.zustimmungAt || null,
      partner: partnerFuerAdmin(e), partnerBeendet: e.partnerBeendet && typeof e.partnerBeendet === 'object' ? e.partnerBeendet : null,
      linkGueltig, link: e.code && (linkGueltig || e.partner) ? empfLink(e.code) : null,   // Link einer Freischaltung auch, solange das Programm aus ist
      summen: empf.teilnehmerSummen(u.id, orders, auszahlungen, opts),
    };
  }).sort((a, b) => String(b.beigetretenAt).localeCompare(String(a.beigetretenAt)));
  // Gelöschte Konten mit noch offenen Provisionen oder Anforderungen (Provisionen und Auszahlungen behalten die Konto-ID): als eigene
  // Zeilen „Konto gelöscht“ mit dem zuletzt bekannten Code — so kann der Admin auf Nachricht hin noch auszahlen (/mitmachen § 5)
  const bekannt = new Set(users.map((u) => u.id));
  const geloescht = new Map();   // userId → zuletzt bekannter Code
  for (const o of orders) {
    for (const p of Array.isArray(o.provisionen) ? o.provisionen : []) {
      if (!p?.userId || bekannt.has(p.userId)) continue;
      // Code: seit dem Zusammenführen mit der Galerie in jeder Provision (auch einer reinen Galerie-Provision), ältere über den Link
      const code = empf.codeNorm(p.code) || (o.empfehlung?.userId === p.userId ? o.empfehlung.code : '');
      if (!geloescht.has(p.userId) || code) geloescht.set(p.userId, code || geloescht.get(p.userId) || '');
    }
  }
  for (const a of auszahlungen) if (a.userId && !bekannt.has(a.userId)) geloescht.set(a.userId, a.code || geloescht.get(a.userId) || '');
  for (const [userId, code] of geloescht) {
    const summen = empf.teilnehmerSummen(userId, orders, auszahlungen, opts);
    const sperre = empfSperrenGeloescht.find((x) => x.userId === userId);   // vor dem Löschen gesperrt (Verstoß) → im Admin sichtbar lassen
    if (summenOffen(summen)) teilnehmer.push({ userId, geloescht: true, name: '', email: '', emailVerified: false, code: code || sperre?.code || '', codeEigen: false, codeAnzeige: empf.codeLesbar(code || sperre?.code || ''), alias: '', aktiv: false, gesperrt: !!sperre, ...(sperre?.gesperrtAt ? { gesperrtAt: sperre.gesperrtAt } : {}), prozent: null, beigetretenAt: null, beendetAt: null, bedingungenFassung: '', zustimmungAt: null, partner: null, partnerBeendet: null, linkGueltig: false, link: null, summen });
  }
  const bestellungen = {};
  for (const o of orders) {
    if (!o.empfehlung && !(Array.isArray(o.provisionen) && o.provisionen.length)) continue;
    bestellungen[o.orderId] = {
      empfehlung: o.empfehlung || null,
      // Partner-Rabatt dieser Bestellung (Code im Gutscheinfeld, wie ein %-Gutschein) — für „Über den Code … (Rabatt …)“
      ...(o.coupon?.empfehlung === true ? { rabatt: { code: o.coupon.code, prozent: o.coupon.value, off: o.coupon.off } } : {}),
      provisionen: (Array.isArray(o.provisionen) ? o.provisionen : []).map((p) => ({ ...p, ...empf.provisionStatus(o, p, { halteTage: opts.halteTage, now: opts.now }), voll: p.betrag })),
    };
  }
  const konto = (id) => users.find((u) => u.id === id) || null;
  return {
    ok: true, einstellungen: settings.empfehlung, rev: settings.rev, teilnehmer, bestellungen,
    auszahlungen: auszahlungen.slice().sort((a, b) => String(b.at).localeCompare(String(a.at)))
      .map((a) => {
        // Rolle „admin“ erledigt keine Auszahlungen (nur der Inhaber) → sieht IBAN bzw. PayPal-Adresse nur maskiert, ohne Kontoinhaber
        const { ziel, kontoinhaber, ...rest } = a;
        const bank = inhaber ? { ...(ziel ? { ziel: a.art === 'ueberweisung' ? empf.ibanGruppiert(ziel) : ziel } : {}), ...(kontoinhaber ? { kontoinhaber } : {}) } : {};
        return { ...rest, ...bank, name: konto(a.userId)?.name || '', email: konto(a.userId)?.email || '', kontoGeloescht: !konto(a.userId) };
      }),
  };
}
/**
 * Mail „Dein persönlicher Empfehlungslink“ an eine freigeschaltete Person (Freischalten, Code geändert, „Mail senden“) → { status, error }
 * wie die Einladungsmail: 'deaktiviert' (Versand aus), 'wartet'/'gesendet' (unterwegs) oder 'fehler'. Setzt partner.mailAt, wenn sie
 * unterwegs ist. Zahlen nur aus Einstellungen und Freischaltung. alterCode (lesbar): beim Code-Wechsel — die Mail sagt, dass er nicht mehr gilt.
 */
async function partnerMailSenden(u, { geaendert = false, alterCode = '' } = {}) {
  const e = teilnahmeVon(u);
  const p = e ? empf.partnerNorm(e.partner) : null;
  if (!p) return { status: 'fehler', error: 'Nicht freigeschaltet.' };
  try {
    const s = settings.empfehlung, prozent = empf.eigenerSatz(e.prozent);
    const name = kontoMailName(u.name);
    const m = empfehlungFreigeschaltet({ user: { name, email: u.email }, alias: String(e.alias || ''), code: e.code, codeAnzeige: empfCodeAnzeige(e), link: empfLink(e.code),
      rabatt: p.rabatt, mitAktion: p.mitAktion, satzLink: prozent ?? s.prozent, satzGalerie: prozent ?? s.prozentGalerie, halteTage: s.halteTage, mindestAuszahlung: s.mindestAuszahlung,
      zustimmungOffen: !e.zustimmungAt, geaendert, alterCode, settings, baseUrl: baseUrlFor(settings) });
    const r = await mailer.queue({ to: { name, email: u.email }, subject: m.subject, text: m.text, html: m.html, kind: 'empfehlung-partner', ref: u.id });
    const status = r?.status || 'wartet';
    if (status !== 'deaktiviert' && status !== 'fehler' && u.empfehlung?.partner) { u.empfehlung.partner.mailAt = new Date().toISOString(); await saveUsers(); }
    return { status, error: r?.error || '' };
  } catch (err) {
    console.error('Mail an die freigeschaltete Person fehlgeschlagen:', err?.message || err);
    return { status: 'fehler', error: 'Die Mail ließ sich nicht verschicken.' };
  }
}
/**
 * Mail „Dein Empfehlungslink gilt nicht mehr“ nach „Freischaltung beenden“ (Haken im Admin, /mitmachen § 9 „ich sage dir Bescheid“) →
 * { status, error } wie partnerMailSenden. altAnzeige = beendeter Code (lesbar); mit „Link für alle“ nennt sie den neuen Link ohne Rabatt.
 */
async function partnerEndeMailSenden(u, altAnzeige) {
  try {
    const name = kontoMailName(u.name);
    const m = empfehlungFreischaltungBeendet({ user: { name, email: u.email }, codeAnzeige: altAnzeige, neuerLink: empfLinkGilt(u) ? empfLink(u.empfehlung.code) : '',
      settings, baseUrl: baseUrlFor(settings) });
    const r = await mailer.queue({ to: { name, email: u.email }, subject: m.subject, text: m.text, html: m.html, kind: 'empfehlung-partner-ende', ref: u.id });
    return { status: r?.status || 'wartet', error: r?.error || '' };
  } catch (err) {
    console.error('Mail „Freischaltung beendet“ fehlgeschlagen:', err?.message || err);
    return { status: 'fehler', error: 'Die Mail ließ sich nicht verschicken.' };
  }
}
/**
 * Beim Start (nach users.json, Einstellungen und Prüfsummen): Teilnahmen von vor den Partner-Links übernehmen und kaputte Felder
 * normalisieren (empf.teilnahmeLaden — wer einen aktiven Link hatte, behält ihn als „freigeschaltet, Rabatt 0 %“). Idempotent; speichert
 * nur bei Änderungen. Warnt, wenn ein Teilnehmer-Code wie ein Gutschein heißt (in der Kasse gilt dann der Gutschein).
 */
function empfehlungBestandPruefen() {
  const jetzt = new Date().toISOString();
  let geaendert = 0, uebernommen = 0;
  const ueberlauf = [];
  for (const u of users) {
    if (!u || u.empfehlung === undefined || u.empfehlung === null) continue;
    if (!teilnahmeVon(u)) {
      // beschädigt (Liste, Text, Zahl …): keine Teilnahme — sonst zählte das Konto im Admin als Teilnehmer, und eine Freischaltung darauf
      // ginge beim Speichern verloren (JSON verwirft Eigenschaften einer Liste); frühere Codes lassen sich daraus nicht lesen
      console.warn(`⚠️  Empfehlungsprogramm: Konto ${u.id}: Teilnahme unlesbar (${Array.isArray(u.empfehlung) ? 'Liste' : typeof u.empfehlung}) – entfernt`);
      u.empfehlung = null; geaendert++;
      continue;
    }
    const r = empf.teilnahmeLaden(u.empfehlung, { jetzt });
    for (const w of r.warnungen) console.warn(`⚠️  Empfehlungsprogramm: Konto ${u.id}: ${w}`);
    ueberlauf.push(...r.ueberlauf);
    if (!r.geaendert) continue;
    u.empfehlung = r.e; geaendert++; uebernommen += r.uebernommen;
  }
  if (ueberlauf.length) empfCodesSperren(ueberlauf).catch(speicherFehler('empfehlung-codes-alt.json'));
  if (geaendert) {
    saveUsers().catch(speicherFehler('users.json'));
    if (uebernommen) console.log(`🤝 Empfehlungsprogramm: ${uebernommen} Teilnahme(n) von vor den Partner-Links übernommen – ihr Link bleibt (freigeschaltet, Rabatt 0 %)`);
    if (geaendert > uebernommen) console.log(`🤝 Empfehlungsprogramm: ${geaendert - uebernommen} Teilnahme(n) beim Start vervollständigt`);
  }
  const gutscheine = new Set((settings.coupons || []).map((c) => empf.codeSchluessel(c?.code)));
  for (const u of users) {
    const c = u?.empfehlung?.code;
    if (c && gutscheine.has(empf.codeSchluessel(c))) console.warn(`⚠️  Empfehlungsprogramm: Code von Konto ${u.id} heißt wie ein Gutschein – in der Kasse gilt der Gutschein`);
  }
}
/**
 * Auszahlung anfordern (Konto): den ganzen verfügbaren Betrag, höchstens eine offene Anforderung, ab dem Mindestbetrag → { auszahlung }
 * oder { status, error }. angaben = { art, ziel?, kontoinhaber? } (geprüft vom Aufrufer)
 */
function auszahlungAnfordern(u, angaben) {
  return mitAuszahlungen(async () => {
    if (auszahlungen.some((a) => a.userId === u.id && a.status === 'offen')) return { status: 409, error: 'Du hast schon eine Auszahlung angefordert – wir melden uns, sobald sie erledigt ist.' };
    const s = summenFuer(u.id, await listOrders());
    const min = settings.empfehlung.mindestAuszahlung;
    if (!(s.verfuegbar > 0) || s.verfuegbar + 0.005 < min) return { status: 409, error: `Auszahlen können wir ab ${money(min)} – auszahlbar sind gerade ${money(s.verfuegbar)}.` };
    const a = {
      id: newAuszahlungId(), userId: u.id, code: u.empfehlung?.code || '', at: new Date().toISOString(), betrag: s.verfuegbar, art: angaben.art,
      ...(angaben.ziel ? { ziel: angaben.ziel, zielMaskiert: empf.zielMaskiert(angaben.art, angaben.ziel) } : {}),
      ...(angaben.kontoinhaber ? { kontoinhaber: angaben.kontoinhaber } : {}),
      status: 'offen',
    };
    auszahlungen.push(a);
    await saveAuszahlungen();
    return { auszahlung: a };
  });
}
/**
 * Auszahlung vom Shop anlegen (Admin: gesperrter Teilnehmer, gelöschtes Konto, Programm beendet) → { auszahlung } oder { status, error }.
 * Betrag höchstens der verfügbare (Teilbetrag erlaubt, etwa ohne Provisionen aus einem Verstoß), höchstens eine offene Anforderung;
 * erledigt wird sie wie eine Anforderung (Guthaben-Code, „Ausgezahlt …“, „Ablehnen …“). Ohne IBAN/PayPal-Adresse — die kennt der Admin.
 */
function auszahlungAnlegen(userId, { betrag, art, notiz, von = '' }) {
  return mitAuszahlungen(async () => {
    if (auszahlungen.some((a) => a.userId === userId && a.status === 'offen')) return { status: 409, error: 'Für dieses Konto ist schon eine Auszahlung angefordert – bitte die zuerst erledigen.' };
    const s = summenFuer(userId, await listOrders());
    if (!(s.verfuegbar > 0)) return { status: 409, error: 'Für dieses Konto ist gerade nichts auszahlbar.' };
    if (betrag > s.verfuegbar + 0.005) return { status: 400, error: `Höchstens ${money(s.verfuegbar)} (auszahlbar).` };
    const u = users.find((x) => x.id === userId) || null;
    const code = u?.empfehlung?.code || auszahlungen.filter((a) => a.userId === userId).map((a) => a.code).filter(Boolean).pop()
      || (await listOrders()).flatMap((o) => (Array.isArray(o.provisionen) ? o.provisionen : []).filter((x) => x?.userId === userId).map((x) => empf.codeNorm(x.code))).filter(Boolean).pop() || '';
    const a = { id: newAuszahlungId(), userId, code, at: new Date().toISOString(), betrag, art, status: 'offen', angelegt: 'admin', ...(von ? { angelegtVon: von } : {}), ...(notiz ? { notiz } : {}) };
    auszahlungen.push(a);
    await saveAuszahlungen();
    return { auszahlung: a };
  });
}
/** IBAN bzw. PayPal-Adresse ZIEL_LOESCHEN_TAGE nach Auszahlung/Ablehnung aus der Anforderung löschen (Start, täglich) — Betrag und Datum bleiben (Beleg) */
function auszahlungsZieleLoeschen(now = Date.now()) {
  return mitAuszahlungen(async () => {
    let n = 0;
    for (const a of auszahlungen) {
      const t = Date.parse(a.ausgezahltAt || a.abgelehntAt || '');
      if (a.status !== 'offen' && (a.ziel || a.kontoinhaber) && Number.isFinite(t) && now - t >= empf.ZIEL_LOESCHEN_TAGE * TAG_MS) {
        delete a.ziel; delete a.kontoinhaber;
        a.zielGeloeschtAt = new Date(now).toISOString();
        n++;
      }
    }
    if (n) { await saveAuszahlungen(); console.log(`🧹 Empfehlungsprogramm: IBAN/PayPal-Adresse in ${n} Auszahlung(en) gelöscht (${empf.ZIEL_LOESCHEN_TAGE} Tage nach der Auszahlung)`); }
    return n;
  });
}

// ---------------------------------------------------------------------------
// Rechtsseiten (lib/legal.js): /impressum /datenschutz /agb /widerruf /versand — HTML aus den Einstellungen gerendert.
// Das Modul wird dynamisch geladen: fehlt es (oder ist es fehlerhaft), antworten die Routen mit 503 und einer
// Notseite mit den Anbieterangaben, statt den Server zu stoppen.
// ---------------------------------------------------------------------------
const LEGAL_ROUTES = ['impressum', 'datenschutz', 'agb', 'widerruf', 'versand', 'mitmachen'];   // mitmachen: Teilnahmebedingungen Galerie + Empfehlungsprogramm
let legalMod = null;
let legalWarned = false;
async function legalModule() {
  if (legalMod) return legalMod;
  try {
    const m = await import('./lib/legal.js');
    if (typeof m.renderLegalPage !== 'function') throw new Error('renderLegalPage fehlt');
    legalMod = m;
    legalWarned = false;
  } catch (err) {
    if (!legalWarned) { legalWarned = true; console.warn(`⚠️  Rechtsseiten nicht verfügbar (lib/legal.js): ${err?.message || err}`); }
    return null;
  }
  return legalMod;
}
/** Notseite (503), solange lib/legal.js fehlt: wenigstens Anbieter und Kontakt, bei /widerruf der Weg per E-Mail */
function legalFallbackHTML(slug) {
  const co = settings.company || {};
  const titel = { impressum: 'Impressum', datenschutz: 'Datenschutz', agb: 'AGB', widerruf: 'Widerruf', versand: 'Versand & Zahlung' }[slug] || 'Rechtliches';
  const anbieter = [co.name || BRAND, co.owner, co.street, companyOrt(co)].map((x) => String(x || '').trim()).filter(Boolean).map(esc).join('<br>');
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${titel} · ${BRAND}</title>
  <style>body{font-family:system-ui,sans-serif;background:#f4efe7;color:#211d18;max-width:640px;margin:40px auto;padding:0 20px;line-height:1.6}h1{font-family:Georgia,serif;font-weight:normal}a{color:#9e4f2c}</style></head><body>
  <h1>${titel}</h1><p>Diese Seite ist gleich wieder erreichbar – bitte versuch es in ein paar Minuten noch einmal.</p>
  <p><b>Anbieter</b><br>${anbieter}${co.email ? `<br>E-Mail: ${esc(co.email)}` : ''}</p>
  ${slug === 'widerruf' && co.email ? `<p>Du möchtest einen Vertrag widerrufen? Schreib uns einfach eine E-Mail an ${esc(co.email)}.</p>` : ''}
  <p><a href="/">Zurück zum Shop</a></p></body></html>`;
}

// ---------------------------------------------------------------------------
// Öffentliche Adresse für Suchmaschinen und Link-Vorschau: Startseite (Canonical, og:url, og:image, twitter:image),
// robots.txt und sitemap.xml nehmen mail.publicUrl; leer oder lokal (localhost/127.…) → Hauptadresse www.formsam.com
// ---------------------------------------------------------------------------
const HAUPTADRESSE = 'https://www.formsam.com';
function oeffentlicheAdresse() {
  const u = String(settings.mail?.publicUrl || '').trim().replace(/\/+$/, '');
  return /^https?:\/\/[^\s"'<>]+$/i.test(u) && !/^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(u) ? u : HAUPTADRESSE;
}
/**
 * robots.txt: Admin, Belege und Konto-/Admin-API nicht crawlen; Preise, Farben, Texte, Skripte und Stile bleiben frei (braucht
 * die Suchmaschine zum Darstellen der Startseite). Im Wartungsmodus alles sperren (die Datei ist dann ohne Kennwort erreichbar).
 */
function robotsTxt() {
  if (wartungAktiv()) return 'User-agent: *\nDisallow: /\n';
  return ['User-agent: *', 'Disallow: /admin', 'Disallow: /orders/', 'Disallow: /api/admin/', 'Disallow: /api/auth/', '',
    `Sitemap: ${oeffentlicheAdresse()}/sitemap.xml`, ''].join('\n');
}
/** sitemap.xml: Startseite, /vasen mit allen Produkt- und Set-Seiten, /lampen (nur solange Lampenschirme bestellbar sind — sonst noindex), /faq (/uhren nicht — nicht verlinkt, noindex) und die Rechtsseiten aus LEGAL_ROUTES (ohne lastmod — die Rechtsseiten ändern sich mit den Einstellungen) */
function sitemapXml() {
  const base = oeffentlicheAdresse();
  // Produktseiten in der Reihenfolge der Startseite (Adressen wie produktSeite; Kundenentwürfe nicht — /e/<id> ist noindex)
  let produkte = [];
  try { const adr = produktAdressen(); produkte = ['/vasen', ...kuratierteEintraege().filter((e) => adr.vasen.has(e.id)).map((e) => `/vasen/${adr.vasen.get(e.id)}`), ...[...adr.setVon.keys()].map((x) => `/sets/${x}`)]; } catch (err) { console.warn('Sitemap: Produktseiten –', err?.message || err); }
  // Nicht: /entwuerfe (liefert die Startseite mit Canonical / — eine zweite Adresse für dieselbe Seite), Teilen- und Ersteller-Seiten (noindex)
  const urls = ['/', ...produkte, ...(produktAktiv('lampe') ? ['/lampen'] : []), '/faq', ...LEGAL_ROUTES.map((r) => `/${r}`)].map((u) => `  <url><loc>${esc(base + u)}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}
/**
 * Werte für /llms.txt (lib/seiten.js llmsText): Preise, Aufpreise, Versand, Steuer, Lieferzeit und Zahlarten aus denselben Quellen wie
 * /api/pricing und die Preisregel im Browser (preisRegelStand + pricing.js), dazu die Produktseiten (/vasen/<slug>, /sets/<slug>). „Vasen ab“ ohne Aktion = Preisstand ohne laufende Aktionen;
 * läuft eine, kommt ihr „ab“-Preis nur mit gültigem 30-Tage-Bezugspreis dazu (sonst nur der Hinweis auf Aktionspreise), nie ihr Name.
 * Synchron — kein await zwischen preisRegelStand und dem Lesen der Preisregel.
 */
function llmsDaten() {
  // Produktseiten wie in der Sitemap (Reihenfolge der Startseite; Kundenentwürfe nicht) — vor dem Preisstand, Fehler → ohne die Liste
  let produkte = null;
  try {
    const adr = produktAdressen();
    produkte = {
      vasen: kuratierteEintraege().filter((e) => adr.vasen.has(e.id)).map((e) => {
        const f = farbNameRoh(designs[e.code]?.config?.color);
        return { name: `${e.titel}${f ? ` in ${f}` : ''}`, pfad: `/vasen/${adr.vasen.get(e.id)}` };
      }),
      sets: [...adr.setVon.entries()].map(([slug, s]) => ({ name: s.name, anzahl: s.eintraege.length, pfad: `/sets/${slug}` })),
    };
  } catch (err) { console.warn('llms.txt: Produktseiten –', err?.message || err); }
  const pr = settings.pricing, laufende = aktiveAktionen();
  preisRegelStand([]);
  const normal = preisRegel.abPreis('vase');
  const stand = preisRegelStand(laufende);
  const ab = laufende.length ? preisRegel.abPreis('vase') : null;
  const lampeAb = lampenAb();
  const plus = (v) => `+${preisRegel.fmt(v)}`;
  const aufpreise = [
    ...Object.entries(pr.muster || {}).filter(([, v]) => euro(v) > 0).map(([k, v]) => `Oberfläche ${preisRegel.MUSTER_LABEL[k] || k} ${plus(euro(v))}`),
    ...(euro(pr.gravur) > 0 ? [`Gravur ${plus(euro(pr.gravur))}`] : []),
    ...(euro(pr.farbschrift) > 0 ? [`Farbschrift (zweite Farbe für die Gravur) ${plus(euro(pr.farbschrift))}`] : []),
    ...oeffentlicheFarben().filter((c) => c.aufpreis > 0 && !c.aufAnfrage).map((c) => `Farbe ${c.name} ${plus(c.aufpreis)}`),
  ];
  const farben = oeffentlicheFarben(), s = settings.startseite || startseiteLib.startseiteVorgabe(), tel = String(settings.company?.phone || '').trim();
  const co = settings.company || {}, staffel = preisRegel.discountTeaser('vase').replace(/\u00a0/g, ' ');
  return {
    base: oeffentlicheAdresse(),
    stand: new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'long', timeStyle: 'short' }).format(new Date()),
    anbieter: { name: co.name || BRAND, owner: co.owner, city: co.city },
    abPreis: normal ? preisRegel.fmt(normal.unit) : '',
    hoeheCm: String(NORMAL_HEIGHT.vase / 10).replace('.', ','),
    aktion: ab && normal && ab.unit < normal.unit - 0.004 ? { ab: preisRegel.fmt(ab.unit), ref: ab.ref?.tiefst > ab.unit ? preisRegel.fmt(ab.ref.tiefst) : '' } : null,
    groessenaufschlag: (pr.volumen?.prozent || 0) > 0 || (pr.volumen?.euro || 0) > 0,
    aufpreise,
    // Mengenrabatt wie der Konfigurator: Läuft eine Aktion ohne „Mengenrabatt zusätzlich“, gilt er nicht zusätzlich zu ihren Preisen (Hinweis
    // statt Weglassen — eine Aktion kann auf Produkte bzw. Muster beschränkt sein)
    mengenrabatt: staffel && laufende.some((a) => !a.mengenrabatt) ? `${staffel} (nicht zusätzlich zu Aktionspreisen)` : staffel,
    ust: preisRegel.ustText({ shop: { kleinunternehmer: !!co.kleinunternehmer } }) === 'inkl. MwSt.' ? 'inkl. MwSt.' : 'Endpreise, keine USt. nach § 19 UStG',
    versand: preisRegel.versandText(stand),
    liefergebiet: String(settings.shop?.liefergebiet || '').trim() || 'Deutschland',
    lieferzeit: preisRegel.lieferzeitAllgemein(farben, lieferzeitText(settings)),
    paypal: !!(settings.paypal?.enabled && settings.paypal?.clientId),
    mail: anfrageAntwortAdresse() || '',
    telefon: s.kontakt?.telefonZeigen && tel ? tel : '',
    produkte,
    lampen: lampeAb === null ? null : { ab: preisRegel.fmt(lampeAb) },   // null: Lampenschirme nicht bestellbar → /lampen fehlt in der Liste
  };
}
/** Günstigster Lampenschirm in € (kleinste Größe je Form und Oberfläche, bestellbare Farbe mit dem niedrigsten Aufpreis) — null, wenn nicht bestellbar */
function lampenAb() {
  if (!produktAktiv('lampe')) return null;
  const farben = oeffentlicheFarben().filter((c) => !c.aufAnfrage).map((c) => c.aufpreis);
  return Math.round((Math.min(...lampenKleinste().map((c) => lampenPreis(c, settings.pricing.lampe))) + (farben.length ? Math.min(...farben) : 0)) * 100) / 100;
}
/**
 * Startseite (public/index.html) ohne HTML-Kommentare (lib/startseite.js ohneHtmlKommentare — die Doku bleibt im Quelltext), mit den
 * Kerninfos schon im HTML (kerninfoEinsetzen, Werte aus startseiteWerte), Canonical, Vorschau-Adressen und strukturierten Daten
 * (JSON-LD) aus der öffentlichen Adresse und den Firmendaten. Zwischengespeichert je Dateistand, Adresse, JSON-LD und Kerninfos; das ETag
 * kommt aus dem Ergebnis (ändert sich also auch, wenn eine Aktion beginnt oder endet oder im Admin Adresse, Firmendaten, Preise oder
 * Kontakt wechseln). Gepackt wird über gepackt() wie die statischen Dateien. Gilt für /, /index.html und /entwuerfe.
 */
let startseiteCache = null;   // { key, dateiKey, roh (ohne Kommentare), html, basis }
/**
 * GET /api/startseite — öffentliche Teile der Desktop-Startseite aus settings.startseite (lib/startseite.js): Social-Links, Kontakt
 * (Antwortadresse wie /api/pricing, Telefon nur mit Häkchen), beworbener Gutschein (nur gültig), Kundenstimmen samt Pflichthinweis (nur mit
 * Hinweis und Einträgen), Siegel, Presse und Sets mit den öffentlichen Feldern ihrer (noch freigegebenen) Galerie-Entwürfe.
 */
function startseiteOeffentlich() {
  const s = settings.startseite || startseiteLib.startseiteVorgabe(), tel = String(settings.company?.phone || '').trim();
  const kuratiert = galerieLib.galerieSortieren(galerie.filter((e) => galerieSichtbar(e) && !e.ownerUserId), 'beliebt');
  const eintragVon = (id) => { const e = galerie.find((x) => x.id === id); return e && galerieSichtbar(e) ? galerieFuerAlle(e) : null; };
  return {
    ok: true,
    social: startseiteLib.socialOeffentlich(s.social),
    kontakt: { email: anfrageAntwortAdresse() || '', telefon: s.kontakt?.telefonZeigen && tel ? tel : '', erreichbarkeit: s.kontakt?.erreichbarkeit || '' },
    aktionCode: startseiteLib.aktionCodeOeffentlich(s.aktion?.code, settings.coupons),
    bewertungen: startseiteLib.bewertungenOeffentlich(s.bewertungen),
    // Vertrauen (Team vertrauen): Siegel/Presse nur vom Inhaber bestätigt, Bild nur, wenn die Datei noch da ist; „Zuhause“: zeigen (Häkchen im
    // Admin, Vorgabe aus) und Herkunft der Fotos
    siegel: startseiteLib.nachweiseOeffentlich(s.siegel, { bildGibts: startseiteBildGibts }),
    presse: startseiteLib.nachweiseOeffentlich(s.presse, { bildGibts: startseiteBildGibts }),
    zuhause: startseiteLib.zuhauseOeffentlich(s.zuhause),
    sets: startseiteLib.setsOeffentlich(s.sets ?? null, { eintragVon, kuratiert }),
  };
}
/** Bild eines Siegels/Presseeintrags (/img/gallery/<Datei>, Muster geprüft in lib/startseite.js) existiert noch? */
const startseiteBildGibts = (bild) => /^\/img\/gallery\/[\w.-]+$/.test(bild) && !bild.includes('..') && existsSync(path.join(PUBLIC, 'img', 'gallery', bild.slice('/img/gallery/'.length)));
/**
 * Kerninfos der Startseite für kerninfoEinsetzen (lib/startseite.js) — aus denselben Modulen und Einstellungen, mit denen der Browser sie
 * danach noch einmal einsetzt, damit nie zwei verschiedene Angaben dastehen: Hero-Preis „Vasen ab …“ = pricing.js abPreis('vase') mit
 * versandHTML (Preisstand über preisRegelStand, Farben wie /api/colors; wie js/ss-bilder.js heroPreis), Lieferzeit wie cart.js fillShopInfo
 * (lieferzeitAllgemein mit der allgemeinen Lieferzeit), Steuerzeile wie js/startseite.js fuss (ustText), PayPal wie /api/pricing,
 * Kontaktadresse wie /api/pricing → kontakt, Telefon und Erreichbarkeit wie /api/startseite, Download-Schalter wie app.js, Preis des
 * Konfigurators (#price, #cta-mini-price, #mb-price) = Stückpreis der Startgestaltung wie app.js renderPrices (KONFIGURATOR_START in der
 * ersten Farbe der Farbleiste: /api/colors, matt zuerst) — nicht abPreis (Minimum über alle Muster und Farben).
 * Bei jeder Anfrage neu (Aktionen beginnen und enden mit der Zeit) — synchron, ohne await zwischen preisRegelStand und abPreis.
 */
/** Startgestaltung des Konfigurators: app.js (geometry.js DEFAULTS, setProduct('vase') → erste Form „Flasche“, Standardhöhe), ohne Gravur */
const KONFIGURATOR_START = Object.freeze({ product: 'vase', preset: 'flasche', height: NORMAL_HEIGHT.vase, width: 1, pattern: 'rippen', ribs: 64, depth: 0.9, twist: 0, text: '' });
const FINISH_REIHE = { matt: 0, glanz: 1, metall: 2 };   // Reihenfolge der Farbleiste in app.js (matt zuerst, sonst wie /api/colors)
function startseiteWerte() {
  const stand = preisRegelStand(aktiveAktionen());
  const ab = preisRegel.abPreis('vase');
  const erste = [...oeffentlicheFarben()].sort((a, b) => (FINISH_REIHE[a.finish] ?? 0) - (FINISH_REIHE[b.finish] ?? 0))[0] || null;
  const start = preisRegel.unitPrice({ product: 'vase', saucer: false, config: { ...KONFIGURATOR_START }, color: erste?.id || null, colorName: erste?.name || '' });
  const farben = oeffentlicheFarben(), standard = lieferzeitText(settings);
  const lang = preisRegel.lieferzeitAllgemein(farben, standard), kurz = preisRegel.lieferzeitAllgemein(farben, standard, { kurz: true });
  const ust = preisRegel.ustText({ shop: { kleinunternehmer: !!settings.company?.kleinunternehmer } });
  const s = settings.startseite || startseiteLib.startseiteVorgabe(), tel = String(settings.company?.phone || '').trim();
  return {
    mail: anfrageAntwortAdresse() || '',
    lieferzeit: { lang, kurz, dativ: lang.replace(/\b(Werkt|T)age\b/g, '$1agen') },
    liefergebiet: String(settings.shop?.liefergebiet || '').trim() || 'Deutschland',
    heroPreis: ab ? `Vasen ab <span class="ss-preis">${preisRegel.fmt(ab.unit)}</span> <span class="ss-b-versand">${preisRegel.versandHTML({ kurz: true }, stand)}</span>` : '',
    startPreis: start > 0 ? preisRegel.fmt(start) : '',
    steuer: ust === 'inkl. MwSt.' ? 'Preise inkl. MwSt.' : 'Endpreise, keine USt. nach § 19 UStG',
    paypal: !!(settings.paypal?.enabled && settings.paypal?.clientId),
    telefon: s.kontakt?.telefonZeigen && tel ? { text: tel, nr: tel } : null,
    erreichbarkeit: String(s.kontakt?.erreichbarkeit || ''),
    stlAus: settings.shop?.stlDownload === false,
  };
}
function startseite() {
  const file = path.join(PUBLIC, 'index.html');
  if (!existsSync(file)) return null;
  const st = statSync(file), base = oeffentlicheAdresse(), dateiKey = `${st.mtimeMs}|${st.size}`;
  // Reihenfolge: Kommentare entfernen (einmal je Dateistand), Kerninfos einsetzen, Canonical/Vorschau, JSON-LD
  const roh = startseiteCache?.dateiKey === dateiKey ? startseiteCache.roh : startseiteLib.ohneHtmlKommentare(readFileSync(file, 'utf8'));
  const ld = startseiteJsonLd(roh, base);
  // Die Startseite darf nie brechen: Fehler beim Rechnen der Kerninfos → ausliefern wie die Datei (JS setzt die Werte ohnehin ein)
  let w = null;
  try { w = startseiteWerte(); } catch (err) { console.warn('⚠️  Startseite: Kerninfos nicht berechenbar –', err?.message || err); }
  const key = `${dateiKey}|${base}|${ld}|${JSON.stringify(w)}`;
  if (startseiteCache?.key === key) return startseiteCache;
  const b = esc(base);
  const html = (w ? startseiteLib.kerninfoEinsetzen(roh, w) : roh)
    .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${b}/$2`)
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${b}/$2`)
    .replace(/(<meta (?:property="og:image"|name="twitter:image") content=")[^"]*?(\/img\/brand\/og\.jpg")/g, `$1${b}$2`)
    .replace('</head>', () => `  <script type="application/ld+json">${ld}</script>\n</head>`);
  const basis = `s-${crypto.createHash('sha1').update(html).digest('base64url').slice(0, 20)}`;
  startseiteCache = { key, dateiKey, roh, html, basis };
  return startseiteCache;
}
/**
 * Strukturierte Daten der Startseite (schema.org, ein @graph): OnlineStore (Name, Adresse des Shops, Logo; E-Mail, Telefon und
 * Anschrift nur, wenn eingetragen und kein Platzhalter; founder = Inhaber laut Impressum; contactPoint mit der Kontaktadresse und dem
 * Telefon nur mit „Telefon zeigen“; sameAs nur volle https-Profiladressen aus Admin → Startseite → Social, keine Kurzlinks; areaServed,
 * wenn nur nach Deutschland geliefert wird) und WebSite. @id bleibt #organisation. Die häufigen Fragen zeichnet nur /faq als FAQPage aus (lib/seiten.js) —
 * dieselben Fragen an zwei Adressen wären doppelt; am Desktop zeigt die Startseite sie ohnehin nicht mehr. Bewusst kein Product/Offer
 * auf der Startseite: Die Preise hängen von der Gestaltung ab (Größe, Muster, Gravur, Aktionen) — ein fester Ab-Preis wiche vom Shop ab.
 * Die Produktseiten (/vasen/<slug>, lib/produktseiten.js) tragen Product/Offer, dort steht die Gestaltung genau fest.
 */
function startseiteJsonLd(html, base) {
  const co = settings.company || {}, t = (v) => String(v ?? '').trim();
  const org = { '@type': 'OnlineStore', '@id': `${base}/#organisation`, name: t(co.name) || BRAND, url: `${base}/`, logo: `${base}/img/icons/icon-512.png` };
  if (isEmail(t(co.email))) org.email = t(co.email);
  if (t(co.phone)) org.telephone = t(co.phone);
  if (t(co.owner)) org.founder = [{ '@type': 'Person', name: t(co.owner) }];
  const ss = settings.startseite || startseiteLib.startseiteVorgabe(), mail = anfrageAntwortAdresse();
  const kontakt = { '@type': 'ContactPoint', contactType: 'customer service', availableLanguage: ['de'] };
  if (mail) kontakt.email = mail;
  if (ss.kontakt?.telefonZeigen && t(co.phone)) kontakt.telephone = t(co.phone);
  if (kontakt.email || kontakt.telephone) org.contactPoint = [kontakt];
  const sameAs = startseiteLib.sameAsAdressen(ss.social);
  if (sameAs.length) org.sameAs = sameAs;
  if (/^deutschland$/i.test(t(settings.shop?.liefergebiet) || 'Deutschland')) org.areaServed = { '@type': 'Country', name: 'Deutschland' };
  const platzhalter = /musterstra(ß|ss)e|^0{5}$|musterstadt/i;   // wie PLATZHALTER_RE in lib/legal.js
  if ([co.street, co.zip, co.city].every((v) => t(v) && !platzhalter.test(t(v)))) {
    const land = t(co.country);
    org.address = { '@type': 'PostalAddress', streetAddress: t(co.street), postalCode: t(co.zip), addressLocality: t(co.city),
      addressCountry: !land || /^(deutschland|germany|de)$/i.test(land) ? 'DE' : land };
  }
  const graph = [org, { '@type': 'WebSite', '@id': `${base}/#website`, name: BRAND, url: `${base}/`, inLanguage: 'de-DE', publisher: { '@id': org['@id'] } }];
  // „<“ maskiert: kein „</script>“ aus Firmendaten oder Texten
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
}

// ---------------------------------------------------------------------------
// Kompression der Auslieferung: komprimierbare Dateien (HTML, CSS, JS, JSON, SVG, Manifest), die Startseite und die Rechtsseiten
// werden einmal mit gzip (Stufe 9) und — wenn node:zlib es kann — Brotli (Qualität 11) gepackt und im Speicher gehalten (Schlüssel:
// Pfad + mtime + Größe bzw. Inhalts-Hash; ein neuer Stand ersetzt den alten). Brotli 11 braucht für three.js gut eine Sekunde und
// läuft deshalb nacheinander im Hintergrund (Threadpool); bis es fertig ist, geht gzip raus. Ausgeliefert wird je Accept-Encoding
// (q-Werte zählen, „gzip;q=0“ = nicht erwünscht), mit Content-Length und Vary: Accept-Encoding auch auf der ungepackten Fassung.
// Jede Fassung hat ihr eigenes ETag (…-gz, …-br); If-None-Match ist tolerant (Liste, W/ — z. B. von einem Proxy —, *).
// ---------------------------------------------------------------------------
const KOMPRIMIERBAR = new Set(['.html', '.css', '.js', '.json', '.svg', '.webmanifest']);
const PACK_MIN = 1024, PACK_MAX = 8 * 1024 * 1024;   // Kleinstdateien lohnen nicht; sehr große Textdateien (gibt es in public/ nicht) ungepackt
const BROTLI = typeof zlib.brotliCompress === 'function';
const packeMit = (fn, buf, opts) => new Promise((ok, fail) => fn(buf, opts, (err, out) => (err ? fail(err) : ok(out))));
const packCache = new Map();   // Name (Dateipfad, „startseite“, „recht:<seite>“) → { key, gz, br, gzP, brP } — gz/br: Buffer, sobald fertig
let brotliKette = Promise.resolve();
/** Gepackte Fassungen zu einem Inhalt (laden() → Buffer), je Name nur der aktuelle Stand (key) */
function gepackt(name, key, laden) {
  const alt = packCache.get(name);
  if (alt?.key === key) return alt;
  const e = { key, gz: null, br: null };
  const roh = Promise.resolve().then(laden);
  e.gzP = roh.then((buf) => packeMit(zlib.gzip, buf, { level: zlib.constants.Z_BEST_COMPRESSION })).then((b) => (e.gz = b));
  if (BROTLI) {
    e.brP = brotliKette = brotliKette.catch(() => {}).then(() => roh).then((buf) => packeMit(zlib.brotliCompress, buf, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length },
    })).then((b) => (e.br = b));
  }
  // Fehler (Datei gerade weg, kein Speicher): Eintrag verwerfen — ausgeliefert wird dann ungepackt
  Promise.allSettled([e.gzP, e.brP].filter(Boolean)).then((r) => { if (r.some((x) => x.status === 'rejected') && packCache.get(name) === e) packCache.delete(name); });
  packCache.set(name, e);
  return e;
}
/** Accept-Encoding → Gewichte { br, gzip } (q-Werte; „*“ gilt für Ungenanntes; Brotli nur, wenn node:zlib es kann) */
function kodierungen(req) {
  const q = {};
  for (const teil of String(req.headers['accept-encoding'] || '').slice(0, 500).toLowerCase().split(',')) {
    const [name, ...par] = teil.split(';').map((x) => x.trim());
    if (!name) continue;
    const m = par.map((x) => x.match(/^q\s*=\s*([0-9.]+)$/)).find(Boolean);
    const w = m ? Number(m[1]) : 1;
    q[name] = Number.isFinite(w) ? w : 0;
  }
  const w = (n) => (n in q ? q[n] : '*' in q ? q['*'] : 0);
  return { br: BROTLI ? w('br') : 0, gzip: Math.max(w('gzip'), q['x-gzip'] || 0) };
}
/** Fassung wählen: Brotli, sobald fertig (bei gleichem oder höherem q), sonst gzip; will der Browser nur Brotli, darauf warten → [kodierung, Buffer] */
async function packWahl(q, e) {
  if (q.br > 0 && e.br && q.br >= q.gzip) return ['br', e.br];
  if (q.gzip > 0) return ['gzip', e.gz || await e.gzP];
  if (q.br > 0 && e.brP) return ['br', e.br || await e.brP];
  return [null, null];
}
const etagFuer = (basis, enc) => `"${basis}${enc === 'br' ? '-br' : enc === 'gzip' ? '-gz' : ''}"`;
/** If-None-Match (Liste, W/, *): ETag einer noch gültigen Fassung, die der Browser annimmt → für die 304-Antwort, sonst null */
function etagTreffer(req, basis, q, packbar) {
  const inm = String(req.headers['if-none-match'] || '').slice(0, 2000);
  if (!inm) return null;
  const tokens = inm.split(',').map((x) => x.trim().replace(/^W\//, ''));
  const fassungen = [null, ...(packbar && q.gzip > 0 ? ['gzip'] : []), ...(packbar && q.br > 0 ? ['br'] : [])];
  if (tokens.includes('*')) return etagFuer(basis, packbar && q.gzip > 0 ? 'gzip' : null);
  const f = fassungen.find((x) => tokens.includes(etagFuer(basis, x)));
  return f === undefined ? null : etagFuer(basis, f);
}
/** Text-Antwort (Startseite, Rechtsseiten) gepackt aus dem Speicher; HEAD ohne Inhalt */
async function sendeGepackt(req, res, code, headers, name, text, { etagBasis = null } = {}) {
  const buf = Buffer.from(text);
  const q = kodierungen(req), packbar = buf.length > PACK_MIN;
  headers = { ...headers, Vary: 'Accept-Encoding' };
  if (etagBasis) {
    const treffer = etagTreffer(req, etagBasis, q, packbar);
    if (treffer) { res.writeHead(304, { ...headers, ETag: treffer }); return res.end(); }
  }
  let enc = null, body = buf;
  if (packbar) {
    const key = etagBasis || crypto.createHash('sha1').update(buf).digest('base64url');
    const [k, b] = await packWahl(q, gepackt(name, key, () => buf)).catch(() => [null, null]);
    if (b) { enc = k; body = b; }
  }
  res.writeHead(code, { ...headers, ...(etagBasis ? { ETag: etagFuer(etagBasis, enc) } : {}), ...(enc ? { 'Content-Encoding': enc } : {}), 'Content-Length': body.length });
  return res.end(req.method === 'HEAD' ? undefined : body);
}

/**
 * Fehlerseite für Beleg- und Modell-Links (/orders/…) bei 404 (Link unvollständig, falscher Schlüssel, unbekannt) und 429
 * (zu viele Fehlgriffe) — im formsam-Look, mit Weg zur Hilfe, ohne Auskunft darüber, ob es die Bestellung gibt.
 */
function sendBelegFehler(res, code) {
  const co = settings.company || {};
  const mail = String(co.email || '').trim();
  const text = code === 429
    ? '<p>Von deinem Anschluss kamen gerade zu viele Aufrufe mit unvollständigen Links. Bitte versuch es in 15 Minuten noch einmal – mit dem vollständigen Link aus deiner Bestellbestätigung.</p>'
    : '<p>Dieser Link ist unvollständig oder nicht mehr gültig. Den vollständigen Link zu deiner Rechnung findest du in deiner Bestellbestätigung per E-Mail (Knopf „Rechnung ansehen“) – kopiere ihn am besten ganz, er endet mit einem langen Schlüssel.</p>';
  const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${code === 429 ? 'Bitte kurz warten' : 'Link nicht gültig'} · ${BRAND}</title>
  <style>@font-face{font-family:'Fraunces';src:url(/fonts/fraunces-latin.woff2) format('woff2');font-weight:400 700;font-display:swap}
  @font-face{font-family:'Inter';src:url(/fonts/inter-latin.woff2) format('woff2');font-weight:100 900;font-display:swap}
  body{margin:0;background:#f4efe7;color:#211d18;font:16px/1.6 Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
  main{max-width:560px;margin:48px auto;padding:32px 28px;background:#fbf8f2;border-radius:18px;box-shadow:0 14px 36px rgba(33,29,24,.08)}
  .logo{display:block;height:34px;width:auto;margin-bottom:24px}.wortmarke{font-family:Fraunces,Georgia,serif;font-size:30px}
  h1{font-family:Fraunces,Georgia,serif;font-weight:500;font-size:26px;line-height:1.2;margin:0 0 12px}a{color:#9e4f2c}
  @media (max-width:600px){main{margin:16px;padding:24px 20px}}</style></head><body><main>
  ${logoHTML(34)}<h1>${code === 429 ? 'Bitte kurz warten' : 'Dieser Link funktioniert so nicht'}</h1>${text}
  ${mail ? `<p>Findest du die E-Mail nicht mehr? Schreib uns an <a href="mailto:${esc(mail)}">${esc(mail)}</a> und nenn uns deine Bestellnummer – wir schicken dir den Link noch einmal.</p>` : ''}
  <p><a href="/">Zum Shop</a></p></main></body></html>`;
  res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer', ...(code === 429 ? { 'Retry-After': '900' } : {}) });
  res.end(html);
}

// ---------------------------------------------------------------------------
// Seiten Uhren und FAQ (Desktop-Startseite, Team designs; lib/seiten.js): /uhren = „Uhren – Coming soon“ mit „Gib mir Bescheid“ (Link
// /#uhren-bescheid → Anfrageformular mit Anlass „uhren“), /faq = „So funktioniert es“ + häufige Fragen aus content.json mit FAQPage-JSON-LD.
// Gleiche Platzhalter wie im Shop (Lieferzeit inkl. „einzelne Farben länger“, Liefergebiet, Kontaktadresse). Nur GET/HEAD (sonst 405),
// /uhren/ und /faq/ → 301, gepackt und mit ETag wie die Rechtsseiten; Wartungstor davor wie bei der Startseite (nicht frei).
// /lampen = „Lampenschirme aus dem 3D-Drucker“ (lib/lampen-seite.js): Gerüst des Konfigurators mit Preis und „In den Warenkorb“
// (lampenKauf) und dem Frageformular (POST /api/anfrage, Anlass „angebot“); Farben wie /api/colors (oeffentlicheFarben) und der Schalter
// „STL laden“ (shop.stlDownload) stehen als JSON in der Seite. Kurzadressen /lampenschirme,
// /lampenschirm, /lampe und /lampen/ → 301 /lampen (Query bleibt, z. B. ?s=<Schirm>); /lampen/<Datei> bleibt eine statische Datei
// (public/lampen/: lampen.css, js/, img/).
// ---------------------------------------------------------------------------
let seitenZeichen = null;   // Pfad des Bildzeichens (img/brand/formsam-zeichen.svg) für den Kopf — einmal gelesen
function seitenZeichenPfad() {
  if (seitenZeichen === null) {
    try { seitenZeichen = readFileSync(path.join(PUBLIC, 'img/brand/formsam-zeichen.svg'), 'utf8').match(/\sd="([^"]+)"/)?.[1] || ''; } catch { seitenZeichen = ''; }
  }
  return seitenZeichen;
}
function contentJson() {
  try { return JSON.parse(readFileSync(path.join(PUBLIC, 'content.json'), 'utf8')) || {}; } catch { return {}; }
}
async function eigeneSeite(req, res, p, url) {
  const m = p.match(/^\/(uhren|faq|lampen|lampenschirme|lampenschirm|lampe)(\/?)$/);   // Lampen: /lampen samt Kurzadressen
  if (!m) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); send(res, 405, 'Methode nicht erlaubt', 'text/plain; charset=utf-8'); return true; }
  const ziel = m[1].startsWith('lampe') ? 'lampen' : m[1];   // Lampen: /lampenschirme, /lampenschirm, /lampe → 301 /lampen
  if (m[2] || ziel !== m[1]) { res.writeHead(301, { Location: `/${ziel}${url.search}`, 'Cache-Control': 'no-cache' }); res.end(); return true; }
  const base = oeffentlicheAdresse(), zeichen = seitenZeichenPfad();
  // „Sets“ im Kopf nur, wenn die Startseite Sets zeigt (sonst führte /#sets ins Leere)
  let mitSets = true;
  try { mitSets = startseiteOeffentlich().sets.length > 0; } catch { /* im Zweifel wie bisher */ }
  let html;
  if (m[1] === 'uhren') html = seitenLib.uhrenSeite({ base, zeichen, mitSets });
  else if (m[1] === 'lampen') {
    html = lampenSeite({ base, zeichen, mitSets, kontaktMail: anfrageAntwortAdresse(), farben: oeffentlicheFarben(), stl: settings.shop?.stlDownload !== false,
      kauf: lampenKauf() });   // null → kein Preis, kein Warenkorb, nur „Schirm anfragen“
  } else {
    const c = contentJson();
    const werte = { lieferzeit: preisRegel.lieferzeitAllgemein(settings.colors, lieferzeitText(settings)), liefergebiet: String(settings.shop?.liefergebiet || '').trim() || 'Deutschland',
      kontaktMail: anfrageAntwortAdresse(), stlDownload: settings.shop?.stlDownload !== false };   // STL-Frage: Satz zum Download nur, wenn erlaubt
    html = seitenLib.faqSeite({ faq: c.faq, schritte: c.steps, werte, base, zeichen, mitSets });
  }
  const etagBasis = `p-${crypto.createHash('sha1').update(html).digest('base64url').slice(0, 20)}`;
  await sendeGepackt(req, res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }, `seite:${m[1]}`, html, { etagBasis });
  return true;
}

// ---------------------------------------------------------------------------
// Produktseiten (lib/produktseiten.js; SEO, Teilen, Besuch ohne JavaScript): /vasen (alle formsam-Entwürfe und Sets), /vasen/<slug> (ein
// kuratierter Entwurf: galerieSichtbar und ohne Konto — Kundenentwürfe behalten /e/<id>, noindex) und /sets/<slug> (die Sets der
// Startseite, startseiteOeffentlich). Bei jeder Anfrage neu gerechnet (Aktionen beginnen und enden mit der Zeit): Preis, Bezugspreis,
// Lieferzeit, Steuer- und Versandtext aus vaseDaten (dieselbe Rechnung wie Warenkorb und Kasse), Set-Preise wie js/ss-designs.js
// setPreis (pricing.js linePrice + setPreisVon). Nur GET/HEAD (sonst 405), abschließender Slash → 301, gepackt mit ETag, no-cache, hinter
// dem Wartungstor (nicht in WARTUNG_FREI).
// Adressen: slugAus(„<Titel> <Farbe>“) bzw. slugAus(<Set-Name>); gehört ein Slug schon einem anderen Eintrag, den es noch gibt, kommt
// „-<id>“ dazu — den Slug eines versteckten, gelöschten oder ersetzten Eintrags übernimmt ein neuer mit gleichem Namen.
// data/vasen-adressen.json { vasen: { slug: Galerie-ID }, sets: { slug: Set-ID } } wird nur ergänzt bzw. ein Slug neu zugeordnet, nie gekürzt
// (beim Start und bei jedem Aufruf der Seiten bzw. der Sitemap): Ein alter Slug nach einer Umbenennung leitet per 301 weiter; ist der
// Eintrag versteckt oder gelöscht (und kein neuer mit gleichem Namen da), antwortet er mit 410 (noindex). /vasen/<Galerie-ID> und /vasen/<nur-titel> → 301 auf die aktuelle Adresse; unbekannt → 404.
// Maße (Ø, Öffnung) rechnet lib/vasen-masse-worker.js im Hintergrund-Thread (vasenMasseHolen); bis sie da sind, zeigt die Seite nur die Höhe.
// ---------------------------------------------------------------------------
const VASEN_ADRESSEN_FILE = path.join(DATA, 'vasen-adressen.json');
let vasenAdressen = { vasen: {}, sets: {} };
const saveVasenAdressen = speicherKette(VASEN_ADRESSEN_FILE, () => JSON.stringify(vasenAdressen, null, 2));
/** data/vasen-adressen.json laden (fehlt → leer; beschädigt → beiseite, leer weiter — die Adressen entstehen beim nächsten Aufruf neu) */
function loadVasenAdressen() {
  const roh = ladeDatei(VASEN_ADRESSEN_FILE, { pruefe: nurObjekt, beiseite: true });
  const teil = (o, re) => Object.fromEntries(Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {})
    .filter(([k, v]) => k.length <= 80 && produktLib.SLUG_RE.test(k) && typeof v === 'string' && re.test(v)));
  vasenAdressen = { vasen: teil(roh?.vasen, galerieLib.GALERIE_ID_RE), sets: teil(roh?.sets, /^[a-z0-9]{1,40}$/) };
}
/** Farbname eines Entwurfs für Adresse und Text: aktive oder aus dem Shop genommene Farbe (Name aus den Einstellungen), sonst die ID */
const farbNameRoh = (id) => String((settings.colors || []).find((c) => c?.id === id)?.name || id || '').trim();
/** Kuratierte, öffentlich sichtbare Entwürfe in der Reihenfolge der Startseite (galerieSortieren 'beliebt') */
const kuratierteEintraege = () => galerieLib.galerieSortieren(galerie.filter((e) => galerieSichtbar(e) && !e.ownerUserId), 'beliebt');
/**
 * Aktuelle Adressen → { vasen: Map(Galerie-ID → slug), vaseVon: Map(slug → Eintrag), sets: Map(Set-ID → slug), setVon: Map(slug → Set) }.
 * Vergeben in der Reihenfolge der Freigabe (ältester zuerst), damit ein Slug bei Gleichstand stabil bleibt; neue Slugs gehen in die Datei.
 */
function produktAdressen() {
  const vasen = new Map(), vaseVon = new Map(), sets = new Map(), setVon = new Map();
  let neu = false;
  // Der saubere Slug bekommt nur dann „-<id>“, wenn ihn ein ANDERER Eintrag hält, den es noch gibt (aktuelle = sichtbare kuratierte
  // Entwürfe bzw. die Sets der Startseite). Gehört er einem gelöschten, versteckten oder ersetzten Eintrag, übernimmt ihn der neue mit
  // gleichem Namen — sonst antwortete die bekannte Adresse dauerhaft 410, obwohl es „Trio“ bzw. „Twist in Terrakotta“ im Shop gibt.
  const vergeben = (grund, id, zusatz, eigene, karte, aktuelle) => {
    let slug = grund;
    if ((eigene[slug] && eigene[slug] !== id && aktuelle.has(eigene[slug])) || karte.has(slug)) slug = `${grund}-${zusatz}`;
    if (eigene[slug] !== id) { eigene[slug] = id; neu = true; }
    return slug;
  };
  const alt = (e) => String(e.freigegebenAt || e.createdAt || '');
  const kuratiert = galerie.filter((x) => galerieSichtbar(x) && !x.ownerUserId).sort((a, b) => alt(a).localeCompare(alt(b)) || a.id.localeCompare(b.id));
  const vasenIds = new Set(kuratiert.map((e) => e.id));
  for (const e of kuratiert) {
    const slug = vergeben(produktLib.slugAus(`${e.titel} ${farbNameRoh(designs[e.code].config?.color)}`) || e.id.toLowerCase(), e.id, e.id.toLowerCase(), vasenAdressen.vasen, vaseVon, vasenIds);
    vasen.set(e.id, slug); vaseVon.set(slug, e);
  }
  let liste = [];
  try { liste = startseiteOeffentlich().sets; } catch (err) { console.warn('Produktseiten: Sets nicht lesbar –', err?.message || err); }
  const setIds = new Set(liste.map((s) => s.id));
  for (const s of liste) {
    if (!/^[a-z0-9]{1,40}$/.test(s.id)) continue;
    const slug = vergeben(produktLib.slugAus(s.name) || s.id, s.id, s.id, vasenAdressen.sets, setVon, setIds);
    sets.set(s.id, slug); setVon.set(slug, s);
  }
  if (neu) saveVasenAdressen().catch(speicherFehler('vasen-adressen.json'));
  return { vasen, vaseVon, sets, setVon };
}

// --- Maße im Hintergrund-Thread (Design-Code → { h, d, o } in mm, wie der Konfigurator sie zeigt; { fehler } = nicht berechenbar)
const vasenMasse = new Map();
const masseWartet = new Map();   // Code → [Auflöser] (Seitenaufrufe, die kurz auf die Maße warten)
let masseWorker = null, masseLeerlauf = null;
function masseLeerlaufStellen() {
  clearTimeout(masseLeerlauf);
  masseLeerlauf = setTimeout(() => { if (!masseWartet.size) masseWorker?.terminate().catch(() => {}); }, 60000);
  masseLeerlauf.unref();
}
function masseFertig(code, wert) {
  if (wert) vasenMasse.set(code, wert);
  for (const ok of masseWartet.get(code) || []) ok();
  masseWartet.delete(code);
}
/** Maße für die Codes anstoßen (fehlende einmal je Code; ein Worker, erst bei Bedarf, unref, Ende nach 60 s ohne Arbeit) */
function vasenMasseHolen(codes) {
  const fehlen = [...new Set(codes)].filter((c) => designs[c] && !vasenMasse.has(c) && !masseWartet.has(c));
  if (!fehlen.length) return;
  if (!masseWorker) {
    try {
      masseWorker = new Worker(new URL('./lib/vasen-masse-worker.js', import.meta.url), { resourceLimits: { maxOldGenerationSizeMb: 256 } });
    } catch (err) { console.warn('Produktseiten: Maße nicht berechenbar –', err?.message || err); return; }
    const w = masseWorker;
    w.unref();
    w.on('message', (m) => {
      if (!m || typeof m.code !== 'string') return;
      if (m.error) console.warn(`Produktseiten: Maße für ${m.code} nicht berechenbar – ${m.error}`);
      masseFertig(m.code, m.error ? { fehler: true } : { h: m.h, d: m.d, o: m.o });
      masseLeerlaufStellen();
    });
    w.on('error', (err) => console.warn('Produktseiten: Maß-Worker –', err?.message || err));
    w.on('exit', () => { if (masseWorker === w) masseWorker = null; for (const c of [...masseWartet.keys()]) masseFertig(c, null); });
  }
  for (const c of fehlen) { masseWartet.set(c, []); masseWorker.postMessage({ code: c, config: designs[c].config }); }
  masseLeerlaufStellen();
}
/** Maße eines Codes: sofort, wenn bekannt; sonst anstoßen und höchstens warteMs warten (der Haupt-Thread rechnet nie selbst) → Maße | null */
async function vasenMasseFuer(code, warteMs = 0) {
  const m = vasenMasse.get(code);
  if (m) return m.fehler ? null : m;
  vasenMasseHolen([code]);
  if (warteMs > 0 && masseWartet.has(code)) {
    await new Promise((ok) => { const t = setTimeout(ok, warteMs); t.unref(); masseWartet.get(code).push(() => { clearTimeout(t); ok(); }); });
  }
  const n = vasenMasse.get(code);
  return n && !n.fehler ? n : null;
}
/** Beim Start (und nach Änderungen bei Bedarf): Adressen festhalten, Maße aller kuratierten Entwürfe im Hintergrund rechnen */
function produktSeitenAufwaermen() {
  try { produktAdressen(); vasenMasseHolen(kuratierteEintraege().map((e) => e.code)); } catch (err) { console.warn('Produktseiten: Aufwärmen –', err?.message || err); }
}

// --- Bilder: Render aus js/ss-bilder.js (dynamisch geladen — ein Fehler dort hält den Server nicht auf), Größen der Bilddateien einmal gelesen
let ssBilder = null;
import('./public/js/ss-bilder.js').then((m) => { ssBilder = m; }).catch((err) => console.warn('Produktseiten: js/ss-bilder.js nicht ladbar –', err?.message || err));
const bildMassCache = new Map();   // Pfad → { w, h } | null
function bildMasseVon(pfad) {
  if (bildMassCache.has(pfad)) return bildMassCache.get(pfad);
  let m = null;
  if (/^\/img\/(studio|gallery|startseite)\/[\w.-]+\.(webp|jpe?g|png)$/i.test(pfad)) {
    try { const b = galerieLib.bildMasse(readFileSync(path.join(PUBLIC, pfad))); if (b) m = { w: b.w, h: b.h }; } catch { /* Datei fehlt → ohne Bild */ }
  }
  bildMassCache.set(pfad, m);
  return m;
}
/** Bilder eines Entwurfs: zuerst der Render (wenn die Gestaltung GENAU einem Render entspricht), dann das Bild des Eintrags (KI gekennzeichnet) */
function vasenBilder(e, cfg, name) {
  const bilder = [];
  const render = ssBilder?.bildFuerKonfig?.(cfg) || null;
  const rm = render && ssBilder.BILDER[render];
  if (rm) {
    const o = ssBilder.BILD_ORDNER;
    bilder.push({ render: true, src: `${o}${render}.webp`, srcset: `${o}${render}-1x.webp 1x, ${o}${render}.webp 2x`, w: Math.round(rm[0] / 2), h: Math.round(rm[1] / 2),
      alt: `${name} – Ansicht aus dem 3D-Modell des Konfigurators`, karte: { src: `${o}${render}-1x.webp`, w: Math.round(rm[0] / 2), h: Math.round(rm[1] / 2), render: true } });
  }
  const eigen = typeof e.bild === 'string' ? e.bild : null;   // nur feste Bilder (/img/studio|gallery/) — nie /api/design/<CODE>/thumb
  const em = eigen && bildMasseVon(eigen);
  if (em) {
    const gross = eigen.replace(/-700(\.\w+)$/, '$1');
    const gm = gross !== eigen ? bildMasseVon(gross) : null;
    const ki = galerieLib.kiBild(eigen);
    bilder.push({ src: eigen, ...(gm ? { srcset: `${eigen} ${em.w}w, ${gross} ${gm.w}w`, sizes: '(max-width: 1023px) 100vw, 50vw' } : {}), w: em.w, h: em.h, ki,
      alt: `${name}${ki ? ', inszeniert (KI-Inszenierung)' : ''}`, gross: gm ? { src: gross, ...gm } : { src: eigen, ...em }, karte: { src: eigen, w: em.w, h: em.h, ki } });
  }
  return bilder;
}
/** Merkmal „Oberfläche“: „Rippen, 1,1 mm tief, gedreht“ */
function oberflaecheText(c) {
  const name = PATTERN_LABELS[c.pattern] || c.pattern || '';
  if (!name || c.pattern === 'glatt') return name;
  const tiefe = Number(c.depth) > 0 ? `${String(Math.round(c.depth * 10) / 10).replace('.', ',')} mm tief` : '';
  const dreh = Number(c.twist) ? `gedreht${c.flow && c.flow !== 'spirale' && FLOW_LABELS[c.flow] ? ` (${FLOW_LABELS[c.flow]})` : ''}` : '';
  return [name, tiefe, dreh].filter(Boolean).join(', ');
}
/** Produkthinweise wie auf der Rechnung (lib/produkthinweise.js, Wir-Form wie im Shop) — Voronoi- und Standfestigkeits-Satz nur, wenn sie zutreffen */
function produktHinweisTexte(cfgs) {
  return [HINWEIS.material, HINWEIS.wasser, ...(cfgs.some((c) => c?.pattern === 'skelett') ? [HINWEIS.voronoi] : []),
    ...(cfgs.some((c) => c?.preset === 'eigene') ? [HINWEIS.standfest] : [])];
}
/** Hersteller (Art. 19 GPSR) = Anbieter wie /api/pricing → anbieter und der Fuß der Startseite */
function herstellerDaten() {
  const co = settings.company || {}, land = String(co.country || '').trim();
  return { name: co.name || BRAND, owner: co.owner, street: co.street, zip: co.zip, city: co.city, land: land && land !== 'Deutschland' ? land : '', email: isEmail(String(co.email || '').trim()) ? String(co.email).trim() : '' };
}
const liefergebietDE = () => /^deutschland$/i.test(String(settings.shop?.liefergebiet || '').trim() || 'Deutschland');
const formatCodeText = (c) => String(c || '').replace(/(.{3})(?=.)/g, '$1-');   // wie public/js/designcode.js formatCode
/** Ende einer Aktion: „21.12.2026, 00:00 Uhr“ und letzter gültiger Tag (YYYY-MM-DD, deutsche Zeit) fürs JSON-LD */
function aktionBis(iso) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return { bis: '', bisIso: '' };
  const bis = `${new Date(t).toLocaleString('de-DE', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} Uhr`;
  const tag = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t - 1));
  return { bis, bisIso: tag };
}
/**
 * Preis- und Bestellangaben eines kuratierten Entwurfs für Seite und Karte — synchron: vaseDaten setzt den Preisstand, gelesen wird sofort.
 * → { v (vaseDaten), preis (formatiert) | null, aufstellung }
 */
function vasenPreis(e) {
  const v = vaseDaten(e);
  if (!v) return null;
  const p = v.preis;
  const ref = v.ref && v.ref.tiefst > p.unit + 0.004 ? v.ref : null;
  const { bis, bisIso } = p.aktionProzent > 0 ? aktionBis(v.aktionEnde) : { bis: '', bisIso: '' };
  const preis = p.unit > 0 ? {
    betrag: preisRegel.fmt(p.unit), zahl: p.unit, ref: ref ? preisRegel.fmt(ref.tiefst) : null, refText: ref ? preisRegel.referenzText(ref.tiefst) : '',
    bis: ref ? bis : '', bisIso, ust: v.ust, versandText: v.versandText, versandZahl: v.versand, lieferzeit: v.lieferzeit,
  } : null;
  // Preisaufstellung (nur ohne Aktion: sonst stünde die Summe als zweiter Vergleichspreis neben dem Bezugspreis nach § 11 PAngV)
  const plus = (x) => `+${preisRegel.fmt(x)}`, t = p.parts;
  const aufstellung = p.aktionProzent > 0 || !preis ? [] : [
    { text: `Vase in Standardgröße (${produktLib.cm(NORMAL_HEIGHT.vase).replace(' ', ' ')} hoch)`, betrag: preisRegel.fmt(t.grund) },
    ...(t.groesse > 0 ? [{ text: 'Größenaufschlag für mehr Volumen', betrag: plus(t.groesse) }] : []),
    ...(t.muster > 0 ? [{ text: `Oberfläche ${PATTERN_LABELS[v.item.config.pattern] || ''}`.trim(), betrag: plus(t.muster) }] : []),
    ...(t.farbe > 0 ? [{ text: `Farbe ${v.item.colorName}`.trim(), betrag: plus(t.farbe) }] : []),
    ...(t.gravur > 0 ? [{ text: 'Gravur', betrag: plus(t.gravur) }] : []),
    ...(t.farbschrift > 0 ? [{ text: 'Farbschrift', betrag: plus(t.farbschrift) }] : []),
    { text: 'Preis für 1 Stück', betrag: preisRegel.fmt(p.unit) },
  ];
  return { v, preis, aufstellung };
}
/** Karte einer Vase (Liste, „Weitere Entwürfe“) */
function vasenKarte(e, slug, masse) {
  const cfg = designs[e.code].config, name = farbNameRoh(cfg.color);
  const vp = vasenPreis(e);
  const b = vasenBilder(e, cfg, e.titel)[0];
  // Preis nur, wenn „In den Warenkorb“ geht — nicht bei Farbe auf Anfrage und nicht, wenn die Farbe aus dem Shop genommen ist
  return { pfad: `/vasen/${slug}`, titel: e.titel, beschreibung: e.beschreibung || '', farbeName: vp?.v.farbe ? vp.v.item.colorName : name,
    masse: { h: Math.round(Number(cfg.height) || 0), d: masse?.d || null }, preis: vp?.v.bestellbar ? vp.preis || null : null, anfrage: !!vp?.v.anfrage,
    gesperrt: !!vp && !vp.v.anfrage && !vp.v.bestellbar, karte: b?.karte || null };
}
/** Daten der Seite /vasen/<slug> */
async function vasenSeiteDaten(e, adr, basis) {
  const cfg = designs[e.code].config;
  const masse = await vasenMasseFuer(e.code, 2500);
  const andere = kuratierteEintraege().filter((x) => x.id !== e.id && adr.vasen.has(x.id)).slice(0, 4);
  const weitereMasse = new Map(andere.map((x) => [x.id, vasenMasse.get(x.code)]));
  // ab hier synchron: vaseDaten setzt den Preisstand von pricing.js, die Karten lesen ihn sofort
  const vp = vasenPreis(e);
  const { v } = vp;
  const farbeName = v.farbe ? v.item.colorName : farbNameRoh(cfg.color);
  const name = `${e.titel}${farbeName ? ` in ${farbeName}` : ''}`;
  const bilder = vasenBilder(e, cfg, name);
  const ogQuelle = bilder.find((b) => !b.render)?.gross || (bilder[0] ? { src: bilder[0].src, w: bilder[0].w * 2, h: bilder[0].h * 2 } : null);
  const setsMit = [...adr.setVon.entries()].filter(([, s]) => s.eintraege.some((x) => x.id === e.id)).map(([slug, s]) => ({ name: s.name, pfad: `/sets/${slug}` }));
  return {
    ...basis, pfad: `/vasen/${adr.vasen.get(e.id)}`, id: e.id, code: e.code, codeText: formatCodeText(e.code), titel: e.titel, beschreibung: e.beschreibung || '',
    farbeName, form: PRESET_LABELS[cfg.preset] || '', oberflaeche: oberflaecheText(cfg),
    masse: { h: Math.round(Number(cfg.height) || 0), d: masse?.d || null, o: masse?.o || null },
    // Preisblock (samt Streichpreis und „Aktionspreis bis“) nur, wenn bestellbar — sonst „Derzeit nicht bestellbar“ bzw. „Preis auf Anfrage“
    preis: v.bestellbar ? vp.preis : null, aufstellung: v.bestellbar ? vp.aufstellung : [], bestellbar: v.bestellbar && !!vp.preis, anfrage: v.anfrage, sperre: v.sperre,
    links: { warenkorb: `/?entwurf=${encodeURIComponent(e.id)}&kaufen=1`, anpassen: `/?d=${encodeURIComponent(e.code)}#gestalten`, anfrage: '/#angebot' },
    bilder, ogBild: ogQuelle ? { ...ogQuelle, alt: name } : null, hinweise: produktHinweisTexte([cfg]), hersteller: herstellerDaten(),
    sets: setsMit, weitere: andere.map((x) => vasenKarte(x, adr.vasen.get(x.id), weitereMasse.get(x.id))), liefergebietDE: liefergebietDE(),
  };
}
/** Preise eines Sets wie js/ss-designs.js setPreis: gleiche Entwürfe zusammen, linePrice je Zeile, setPreisVon → { einzeln, setpreis, ersparnis } | null */
function setPreisDaten(s) {
  const gruppen = new Map();
  for (const x of s.eintraege) { const g = gruppen.get(x.id); if (g) g.qty++; else gruppen.set(x.id, { x, qty: 1 }); }
  const zeilen = [];
  for (const { x, qty } of gruppen.values()) {
    const c = x.config || {};
    const l = preisRegel.linePrice({ product: c.product || 'vase', config: c, color: c.color || null, qty, saucer: false });
    if (!(l.line > 0)) return null;
    zeilen.push({ gid: x.id, qty, line: l.line });
  }
  return preisRegel.setPreisVon(s, zeilen);
}
/** Daten der Seite /sets/<slug> */
function setSeiteDaten(s, adr, basis) {
  const eintraege = s.eintraege.map((x) => galerie.find((e) => e.id === x.id)).filter((e) => galerieSichtbar(e));
  const vasen = [], items = [];
  let bestellbar = eintraege.length === s.eintraege.length, anfrage = false;
  for (const e of eintraege) {
    const vp = vasenPreis(e), cfg = designs[e.code].config;
    if (vp) items.push(vp.v.item);
    if (!vp?.v.bestellbar) bestellbar = false;
    if (vp?.v.anfrage) anfrage = true;
    const b = vasenBilder(e, cfg, e.titel);
    // je Vase wie /vasen/<slug>: Streichpreis nur mit gültigem Bezugspreis, dazu der 30-Tage-Satz und das Ende der Aktion
    const pr = vp?.v.bestellbar ? vp.preis : null;
    vasen.push({ titel: e.titel, pfad: adr.vasen.has(e.id) ? `/vasen/${adr.vasen.get(e.id)}` : `/e/${e.id}`, produktSeite: adr.vasen.has(e.id), farbeName: vp?.v.farbe ? vp.v.item.colorName : farbNameRoh(cfg.color),
      merkmale: [PRESET_LABELS[cfg.preset], PATTERN_LABELS[cfg.pattern], produktLib.cm(cfg.height)].filter(Boolean).join(' · '),
      betrag: vp?.v.anfrage ? 'auf Anfrage' : pr ? pr.betrag : 'nicht bestellbar', ref: pr?.ref ? { ref: pr.ref, refText: pr.refText, bis: pr.bis } : null,
      bild: b[0] || null, mini: b[0]?.karte?.src || '' });
  }
  // Preis synchron direkt nach dem letzten vaseDaten (gleicher Preisstand)
  const laufende = aktiveAktionen();
  const stand = preisRegelStand(laufende);
  const sp = setPreisDaten(s);
  const ship = settings.pricing.shipping || {};
  const versandfrei = preisRegel.versandText(stand) === 'Versandkostenfrei' || (!!sp && sp.einzeln >= euro(ship.freeFrom));
  let foto = null;
  try { foto = ssBilder?.setFotoFuer?.(s.eintraege) || null; } catch { foto = null; }
  const f = foto ? `${ssBilder.BILD_ORDNER}${foto.name}` : '';
  return {
    ...basis, pfad: `/sets/${adr.sets.get(s.id)}`, id: s.id, name: s.name, beschreibung: s.beschreibung || '',
    foto: foto ? { src: `${f}-900.webp`, srcset: [600, 900, 1216].map((w) => `${f}-${w}.webp ${w}w`).join(', '), w: 1216, h: 1216, alt: foto.alt } : null,
    // ohne Foto: die Renders maßstäblich nebeneinander (nur, wenn jede Vase einen hat — sonst die Bilder der Vasen)
    gruppe: foto ? null : setGruppe(s),
    vasen, preis: sp ? { art: sp.ersparnis > 0 ? 'set' : 'summe', setpreis: preisRegel.fmt(sp.setpreis), einzeln: preisRegel.fmt(sp.einzeln), ersparnis: preisRegel.fmt(sp.ersparnis),
      zahl: sp.ersparnis > 0 ? sp.setpreis : sp.einzeln } : null,
    ust: preisRegel.ustText({ shop: { kleinunternehmer: !!settings.company?.kleinunternehmer } }), versandText: preisRegel.versandText(stand), versandfrei,
    versandZahl: versandfrei ? 0 : euro(ship.flat), lieferzeit: lieferzeitDerZeilen(items),
    bestellbar: bestellbar && !anfrage && !!sp, anfrage, hersteller: herstellerDaten(), hinweise: produktHinweisTexte(eintraege.map((e) => designs[e.code].config)), liefergebietDE: liefergebietDE(),
  };
}
/** Renders eines Sets maßstäblich nebeneinander (nur, wenn jede Vase genau einem Render entspricht) → [{ src, srcset, w, h, hoehe % }] | null */
function setGruppe(s) {
  const r = s.eintraege.map((x) => { const n = ssBilder?.bildFuerKonfig?.(x.config); const m = n && ssBilder.BILDER[n]; return m ? { n, m, mm: Number(x.config?.height) || m[2] } : null; });
  if (r.length < 2 || r.some((x) => !x)) return null;
  const max = Math.max(...r.map((x) => x.mm)), o = ssBilder.BILD_ORDNER;
  return r.slice(0, 4).map(({ n, m, mm }) => ({ src: `${o}${n}-1x.webp`, srcset: `${o}${n}-1x.webp 1x, ${o}${n}.webp 2x`, w: Math.round(m[0] / 2), h: Math.round(m[1] / 2), hoehe: Math.round(1000 * mm / max) / 10 }));
}
/** Daten der Liste /vasen */
function vasenListeDaten(adr, basis) {
  const liste = kuratierteEintraege().filter((e) => adr.vasen.has(e.id));
  const vasen = liste.map((e) => vasenKarte(e, adr.vasen.get(e.id), vasenMasse.get(e.code)));
  const stand = preisRegelStand(aktiveAktionen());
  const sets = [...adr.setVon.entries()].map(([slug, s]) => {
    let foto = null;
    try { foto = ssBilder?.setFotoFuer?.(s.eintraege) || null; } catch { foto = null; }
    // wie die Set-Seite: Farbe auf Anfrage → kein Betrag; ein Entwurf nicht (mehr) bestellbar → kein Preis (vaseDaten setzt denselben
    // Preisstand, setPreisDaten liest ihn danach synchron)
    const ve = s.eintraege.map((x) => galerie.find((g) => g.id === x.id)).map((e) => (e ? vaseDaten(e) : null));
    const anfrage = ve.some((v) => v?.anfrage), bestellbar = ve.every((v) => v?.bestellbar);
    const sp = setPreisDaten(s);
    return { name: s.name, pfad: `/sets/${slug}`, beschreibung: s.beschreibung || '', anzahl: s.eintraege.length,
      preisText: anfrage ? 'Preis auf Anfrage' : !bestellbar || !sp ? '' : sp.ersparnis > 0 ? `Setpreis ${preisRegel.fmt(sp.setpreis)}` : `zusammen ${preisRegel.fmt(sp.einzeln)}`,
      bild: foto ? { src: `${ssBilder.BILD_ORDNER}${foto.name}-600.webp`, w: 600, h: 600, ki: true } : null, gruppe: foto ? null : setGruppe(s) };
  });
  return { ...basis, vasen, sets, kiFussnote: vasen.some((v) => v.karte?.ki) || sets.some((s) => s.bild?.ki),
    ust: preisRegel.ustText({ shop: { kleinunternehmer: !!settings.company?.kleinunternehmer } }), versandText: preisRegel.versandText(stand),
    lieferzeit: preisRegel.lieferzeitAllgemein(settings.colors, lieferzeitText(settings)) };
}
/** Pfadteil sicher dekodieren (kaputte %-Folgen → null) */
const pfadTeil = (s) => { try { return decodeURIComponent(s); } catch { return null; } };
async function produktSeite(req, res, p, url) {
  const m = p.match(/^\/(vasen|sets)(?:\/([^/]+))?(\/?)$/);
  if (!m) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); send(res, 405, 'Methode nicht erlaubt', 'text/plain; charset=utf-8'); return true; }
  // Abfrage (?utm_…, ?ref=) bleibt erhalten — vor dem Anker, sonst ginge sie im Fragment verloren und #sets passte nicht mehr
  const weiter = (ziel, anker = '') => { res.writeHead(301, { Location: `${ziel}${url.search}${anker}`, 'Cache-Control': 'no-cache' }); res.end(); return true; };
  const [, art, teil, slash] = m;
  if (art === 'sets' && !teil) return weiter('/vasen', '#sets');
  if (slash) return weiter(`/${art}${teil ? `/${teil}` : ''}`);
  const adr = produktAdressen();
  const basis = { base: oeffentlicheAdresse(), zeichen: seitenZeichenPfad(), mitSets: adr.sets.size > 0, jahr: new Date().getFullYear() };
  const senden = async (code, name, html, extra = {}) => {
    const etagBasis = `p-${crypto.createHash('sha1').update(html).digest('base64url').slice(0, 20)}`;
    await sendeGepackt(req, res, code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ...extra }, name, html, { etagBasis });
    return true;
  };
  const weg = (set) => senden(410, `seite:weg:${art}`, produktLib.wegSeite({ ...basis, pfad: p, set }), { 'X-Robots-Tag': 'noindex, follow' });
  if (!teil) {
    await Promise.all(kuratierteEintraege().map((e) => vasenMasseFuer(e.code, 2500)));
    return senden(200, 'seite:vasen', produktLib.vasenListe(vasenListeDaten(adr, basis)));
  }
  const roh = pfadTeil(teil);
  if (roh == null || roh.length > 120) { sendNichtGefunden(req, res, p, url); return true; }
  const klein = roh.toLowerCase();
  if (art === 'vasen') {
    const e = adr.vaseVon.get(roh);
    if (e) return senden(200, `seite:vase:${e.id}`, produktLib.vaseSeite(await vasenSeiteDaten(e, adr, basis)));
    if (adr.vaseVon.has(klein)) return weiter(`/vasen/${klein}`);
    const id = galerieIdAus(roh);
    if (id && adr.vasen.has(id)) return weiter(`/vasen/${adr.vasen.get(id)}`);
    const frueher = vasenAdressen.vasen[klein];
    if (frueher) return adr.vasen.has(frueher) ? weiter(`/vasen/${adr.vasen.get(frueher)}`) : weg(false);
    const titel = kuratierteEintraege().find((x) => adr.vasen.has(x.id) && produktLib.slugAus(x.titel) === klein);
    if (titel) return weiter(`/vasen/${adr.vasen.get(titel.id)}`);
    if (id && galerie.some((x) => x.id === id && !x.ownerUserId)) return weg(false);   // kuratierter Entwurf, aber nicht (mehr) sichtbar
  } else {
    const s = adr.setVon.get(roh);
    if (s) return senden(200, `seite:set:${s.id}`, produktLib.setSeite(setSeiteDaten(s, adr, basis)));
    if (adr.setVon.has(klein)) return weiter(`/sets/${klein}`);
    if (adr.sets.has(klein)) return weiter(`/sets/${adr.sets.get(klein)}`);
    const frueher = vasenAdressen.sets[klein];
    if (frueher) return adr.sets.has(frueher) ? weiter(`/sets/${adr.sets.get(frueher)}`) : weg(true);
  }
  sendNichtGefunden(req, res, p, url);
  return true;
}

/**
 * Unbekannte Adresse: API → JSON, Seitenaufrufe (Accept text/html bzw. Pfad ohne Endung) → kleine Seite im formsam-Look mit Weg
 * zurück in den Shop, alles andere (Bilder, Skripte …) → kurzer Text. Rechtsseiten in anderer Schreibweise (/Impressum,
 * /impressum.html) → 301 auf die richtige Adresse. Status bleibt 404.
 */
function sendNichtGefunden(req, res, p, url) {
  if (p.startsWith('/api/')) return send(res, 404, { ok: false, error: 'Unbekannte Schnittstelle' });
  const slug = p.length < 40 ? p.slice(1).toLowerCase().replace(/\/+$/, '').replace(/\.html?$/, '') : '';
  if (LEGAL_ROUTES.includes(slug) && (req.method === 'GET' || req.method === 'HEAD')) {
    res.writeHead(301, { Location: `/${slug}${url.search}`, 'Cache-Control': 'no-cache' });
    return res.end();
  }
  const seite = /text\/html/.test(String(req.headers.accept || '').slice(0, 500)) || !path.extname(p);
  if (!seite) return send(res, 404, 'Nicht gefunden', 'text/plain; charset=utf-8');
  const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Seite nicht gefunden · ${BRAND}</title>
  <style>@font-face{font-family:'Fraunces';src:url(/fonts/fraunces-latin.woff2) format('woff2');font-weight:400 700;font-display:swap}
  @font-face{font-family:'Inter';src:url(/fonts/inter-latin.woff2) format('woff2');font-weight:100 900;font-display:swap}
  body{margin:0;background:#f4efe7;color:#211d18;font:16px/1.6 Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
  main{max-width:560px;margin:48px auto 24px;padding:32px 28px;background:#fbf8f2;border-radius:18px;box-shadow:0 14px 36px rgba(33,29,24,.08)}
  .logo{display:block;height:34px;width:auto;margin-bottom:24px}.wortmarke{font-family:Fraunces,Georgia,serif;font-size:30px}
  h1{font-family:Fraunces,Georgia,serif;font-weight:500;font-size:26px;line-height:1.2;margin:0 0 12px}a{color:#9e4f2c}
  .knopf{display:inline-block;margin-top:8px;padding:10px 22px;border-radius:999px;background:#211d18;color:#f4efe7;text-decoration:none}
  footer{max-width:560px;margin:0 auto 40px;padding:0 28px;font-size:14px;color:#6b6157}footer a{color:inherit}
  @media (max-width:600px){main{margin:16px;padding:24px 20px}footer{padding:0 20px}}</style></head><body><main>
  <a href="/" aria-label="Zur Startseite">${logoHTML(34)}</a><h1>Diese Seite gibt es nicht</h1>
  <p>Unter dieser Adresse ist nichts zu finden – vielleicht ein Tippfehler oder ein veralteter Link.</p>
  <p><a class="knopf" href="/">Zum Shop</a></p></main>
  <footer><a href="/impressum">Impressum</a> · <a href="/datenschutz">Datenschutz</a> · <a href="/agb">AGB</a> · <a href="/widerruf">Widerruf</a></footer></body></html>`;
  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(req.method === 'HEAD' ? undefined : html);
}

// ---------------------------------------------------------------------------
// Finanzen (Admin → 📈 Financial Deep Dive): alle Bestellungen + Kostensätze (settings.finanzen) + Druck-Schätzwerte → lib/finanzen.js.
// Steuerstatus je Rechnung (order.steuer, ältere Rechnungen aus rechnung.html — steuerDerRechnung; ohne Rechnung die aktuelle Einstellung),
// Guthaben-Anteil (guthabenDerBestellung: Zahlungsmittel, kein Rabatt), Provision wirksam nach provisionStatus (Haltefrist des Programms).
// ---------------------------------------------------------------------------
/**
 * Steuerstatus älterer Rechnungen ohne order.steuer (aus rechnung.html, steuerDerRechnung) je Serverlauf merken: Belege ändern sich nie,
 * die Auswertung liest die Datei so einmal statt bei jedem Laden (synchron) — und warnt bei „nicht feststellbar“ nur einmal je Rechnung.
 * Schlüssel orderId|invoiceNo → { kleinunternehmer, satz } bzw. null = nicht feststellbar (dann gilt jeweils die aktuelle Einstellung).
 */
const finanzSteuerGemerkt = new Map();
function finanzSteuerVon(o) {
  if (!o.invoiceNo) return steuerJetzt();
  if (o.steuer && typeof o.steuer.kleinunternehmer === 'boolean') return steuerDerRechnung(o);
  const k = `${o.orderId}|${o.invoiceNo}`;
  if (finanzSteuerGemerkt.has(k)) return finanzSteuerGemerkt.get(k) || steuerJetzt();
  const st = steuerDerRechnung(o);
  finanzSteuerGemerkt.set(k, o.steuer?.quelle === 'rechnung.html' ? st : null);
  return st;
}
async function finanzAuswertung({ von = '', bis = '' } = {}) {
  return finanzLib.finanzAuswertung(await listOrders(), {
    einstellungen: settings.finanzen, printing: settings.printing, normalHeight: NORMAL_HEIGHT, jetzt: new Date(), von, bis,
    kleinunternehmer: !!settings.company?.kleinunternehmer,
    steuerVon: finanzSteuerVon,
    guthabenVon: (o) => guthabenDerBestellung(o)?.off || 0,
    provisionVon: (o, pr) => empf.provisionStatus(o, pr, { halteTage: settings.empfehlung?.halteTage }).betrag,
    bezeichnung: (l) => [finanzLib.kurzBezeichnung(l), oneLine(ohneFinish(String(l.colorName || '')), 40)].filter(Boolean).join(' · '),
  });
}
/** Suchtext für Bestellnummer/Design-Code: groß, ohne Leerzeichen und Bindestriche („k7p-3qx“ = „K7P3QX“) — wie die Suche im Admin-Tab */
const finanzSuche = (v) => String(v ?? '').slice(0, 60).toUpperCase().replace(/[\s-]+/g, '');

// ---------------------------------------------------------------------------
// Bestellungen
// ---------------------------------------------------------------------------
const bestellungenDefekt = new Set();   // Ordner mit unlesbarer order.json — Hinweis im Admin (settingsHinweise)
async function listOrders() {
  if (!existsSync(ORDERS)) return [];
  const dirs = (await readdir(ORDERS, { withFileTypes: true }))
    .filter((d) => d.isDirectory()).map((d) => d.name).sort().reverse();
  const orders = [];
  for (const d of dirs) {
    try { orders.push(await readOrder(d)); bestellungenDefekt.delete(d); } catch (err) {
      // fehlt order.json (Kasse legt den Ordner gerade an) → still überspringen; beschädigt → laut melden statt still verschwinden
      if (err?.code === 'ENOENT') continue;
      if (!bestellungenDefekt.has(d)) console.error(`⚠️  Bestellung ${d}: order.json unlesbar (${err?.message || err}) – sie fehlt im Admin`);
      bestellungenDefekt.add(d);
    }
  }
  // Neueste zuerst nach Bestellzeit (createdAt), nicht nach Ordnernamen — sonst stünde der Altbestand „OV-…“ vor allen „FS-…“ und
  // die Bestellungen eines Tages lägen nach ihrem Zufallsteil durcheinander; ohne lesbare Zeit ans Ende, dann nach Nummer
  const zeit = (o) => { const t = Date.parse(o?.createdAt); return Number.isFinite(t) ? t : 0; };
  return orders.sort((a, b) => zeit(b) - zeit(a) || String(b.orderId || '').localeCompare(String(a.orderId || '')));
}

// ---------------------------------------------------------------------------
// Abgebrochene Kassen aufräumen (Datensparsamkeit — ohne Abschluss gibt es keinen Vertrag): Bestellungen, die nach
// KASSE_AUFRAEUMEN_TAGE noch immer ohne Abschluss, Rechnung und Zahlung sind, werden samt Ordner (Adresse, Modelldateien) gelöscht.
// Ihre Druckdateien (bis 190 MB je Position) schon nach KASSE_DATEIEN_STUNDEN — bei weniger als SPEICHER_KNAPP freiem Speicher nach
// einer Stunde (dann stößt auch ein Upload den Lauf an, höchstens alle 10 Minuten): Wer die Platte mit nie abgeschlossenen Kassen
// füllen will, hält sie so nicht lange belegt. Eine echte Kasse lädt hoch und schließt gleich danach ab.
// Nie angefasst wird, was eine Rechnung/Gutschrift/Storno, eine Zahlung (auch PayPal), einen Status über „neu“, eine Reklamation,
// einen Widerruf, eine Notiz oder Sendungsnummer, eine Admin-Änderung oder eine verschickte Mail hat — und keine Bestellung von
// vor der Rechnungsnummer (die Kasse schreibt seit jeher invoiceNo: null und filesComplete: false). Lauf beim Start und stündlich.
// ---------------------------------------------------------------------------
const KASSE_AUFRAEUMEN_TAGE = 14;
const KASSE_DATEIEN_STUNDEN = 48;
/** Nie abgeschlossene, unberührte Kasse, die mindestens alterMs alt ist */
function kasseAbgebrochen(o, id, now = Date.now(), alterMs = KASSE_AUFRAEUMEN_TAGE * TAG_MS) {
  const at = Date.parse(o?.createdAt);
  return !!o && typeof o === 'object' && o.orderId === id && Number.isFinite(at) && now - at >= alterMs
    && o.invoiceNo === null && o.filesComplete === false && !o.completedAt
    && o.status === 'neu' && (o.paymentStatus ?? 'offen') === 'offen' && o.payment !== 'paypal' && !o.paypalOrderId && !o.paidAt
    && !o.storno && !o.reklamation && !(Array.isArray(o.widerrufe) && o.widerrufe.length)
    && !String(o.adminNote || '').trim() && !String(o.trackingNo || '').trim()
    && !Object.keys(o.mailsSent || {}).length && !(o.history || []).some((h) => h?.by === 'admin');
}
async function abgebrocheneKassenAufraeumen(now = Date.now(), knapp = false) {
  if (!existsSync(ORDERS)) return 0;
  const frei = await speicherFrei();   // auch Messwert für den Admin-Hinweis
  const dateienNach = knapp || (frei !== null && frei < SPEICHER_KNAPP) ? STUNDE_MS : KASSE_DATEIEN_STUNDEN * STUNDE_MS;
  let n = 0;
  for (const d of await readdir(ORDERS, { withFileTypes: true })) {
    if (!d.isDirectory() || !ORDER_ID_RE.test(d.name)) continue;
    const dir = path.join(ORDERS, d.name);
    const release = await lockOrder(d.name);
    try {
      let o;
      try { o = JSON.parse(await readFile(path.join(dir, 'order.json'), 'utf8')); } catch { continue; }   // unlesbar → nie anfassen
      if (!kasseAbgebrochen(o, d.name, now, dateienNach)) continue;
      const dateien = await readdir(dir);
      if (dateien.some((f) => /^(rechnung|gutschrift|storno)\.html$/.test(f))) continue;
      if (kasseAbgebrochen(o, d.name, now)) {
        await rm(dir, { recursive: true, force: true });
        untrackCouponUse(d.name);
        n++;
        console.log(`🧹 Abgebrochene Kasse ${d.name} vom ${dateDE(o.createdAt)} gelöscht (nie abgeschlossen, keine Rechnung, keine Zahlung)`);
        continue;
      }
      // Nur die Druckdateien (und liegengebliebene Temp-Dateien; ein laufender Upload schreibt seine gerade noch → jünger als 20 min)
      let bytes = 0, k = 0;
      for (const f of dateien) {
        if (!/^modell-\d+-[a-z]+\.(stl|3mf)$|\.tmp$/.test(f)) continue;
        const st = await stat(path.join(dir, f)).catch(() => null);
        if (!st || (f.endsWith('.tmp') && Date.now() - st.mtimeMs < 20 * 60e3)) continue;
        await rm(path.join(dir, f), { force: true });
        bytes += st.size; k++;
      }
      if (k) console.log(`🧹 Druckdateien der nie abgeschlossenen Kasse ${d.name} gelöscht (${k} Datei(en), ${Math.round(bytes / 1e6)} MB) – die Bestellung selbst bleibt bis zum ${KASSE_AUFRAEUMEN_TAGE}. Tag`);
    } catch (err) { console.error(`Aufräumen ${d.name} fehlgeschlagen:`, err?.message || err); }
    finally { release(); }
  }
  return n;
}
let aufraeumenLauf = null;
/** Ein Lauf zur Zeit (Start, stündlich, knapper Speicher teilen sich einen laufenden) */
function kassenAufraeumen(knapp = false) {
  aufraeumenLauf ||= abgebrocheneKassenAufraeumen(Date.now(), knapp).catch((err) => console.error('Aufräumen abgebrochener Kassen fehlgeschlagen:', err?.message || err))
    .finally(() => { aufraeumenLauf = null; });
  return aufraeumenLauf;
}

async function handleCheckout(req, res) {
  let data;
  try { data = jsonAusAnfrage(await readBody(req)); } catch { data = null; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return send(res, 400, { ok: false, error: 'Ungültige Anfrage' });
  const { payment, paypalOrderId } = data;
  // Bremse: höchstens KASSE_IP_MAX neue Kassen je IP und Stunde (gezählt wird nur, was eine Bestellung anlegt). Eine bezahlte
  // PayPal-Kasse wird nie gebremst — das Geld ist schon eingezogen (die Zahlung selbst zählt in /api/paypal/create)
  const kasseKey = `kasse:${clientIp(req)}`;
  if (payment !== 'paypal' && rateLimitReached(kasseKey, KASSE_IP_MAX, STUNDE_MS)) return send(res, 429, GEBREMST());
  // PayPal zuerst: Zahlung serverseitig bestätigen (Capture-Speicher bzw. Nachfrage bei PayPal) — ist das Geld schon eingezogen,
  // endet jede Ablehnung danach mit automatischer Erstattung (kasseAbgelehntNachZahlung), nie mit „bezahlt, aber keine Bestellung“.
  // Die PayPal-ID darf nur einmal verwendet werden; Betrag/Währung müssen zur Bestellung passen.
  let paypalCap = null, garantie = null;
  const ppId = String(paypalOrderId || '');
  if (payment === 'paypal') {
    if (!paypalEnabled()) return send(res, 400, { ok: false, error: 'PayPal nicht aktiviert' });
    if (!PAYPAL_ID_RE.test(ppId)) return send(res, 400, { ok: false, error: 'Ungültige PayPal-Zahlungs-ID' });
    // Hängt die Zahlung schon an einer Bestellung, ohne dass der Capture-Speicher sie noch kennt (gekürzt, vor diesem Update) → nie
    // wieder annehmen, auch nicht nach einer Nachfrage bei PayPal (ohne Aufruf dort)
    if (paypalVerbraucht.has(ppId) && !paypalCaptures[ppId]?.usedBy) return send(res, 400, { ok: false, error: 'Zahlung nicht bestätigt (bereits einer Bestellung zugeordnet)' });
    // Eine echte Kasse kommt nach dem Einzug immer mit einer ID aus dem Capture-Speicher — Nachfragen zu IDs, die der Shop gar nicht
    // kennt, gebremst wie beim Einzug (PAYPAL_UNBEKANNT_IP_MAX, nur Fehlgriffe zählen), sonst ließe sich PayPal über den Shop abfragen
    const unbekannt = !paypalCaptures[ppId] && !paypalPending.has(ppId) && !paypalUnklar.has(ppId);
    const bremse = `paypal-unbekannt:${clientIp(req)}`, platz = unbekannt ? bremsePlatz(bremse, PAYPAL_UNBEKANNT_IP_MAX, STUNDE_MS) : 0;
    if (unbekannt && !platz) return send(res, 429, GEBREMST('später'));
    try { paypalCap = await verifyPaypalCapture(ppId); } catch (err) {
      console.error(`PayPal-Prüfung ${ppId} fehlgeschlagen:`, err?.message || err);
      return send(res, 400, { ok: false, error: 'Zahlung nicht bestätigt' });
    }
    if (unbekannt) bremseFrei(bremse, platz);
    if (paypalCap.usedBy) {
      // Antwort auf den ersten Checkout verloren (Netz, Proxy beim Neustart): die Kasse fragt mit derselben Zahlung noch einmal →
      // dieselbe, noch nicht abgeschlossene Bestellung (nur für dieselbe E-Mail-Adresse), weiter mit Upload und Abschluss
      const wieder = await paypalKasseWieder(paypalCap.usedBy, ppId, kundeAus(data.customer).email);
      return wieder ? send(res, 200, wieder) : send(res, 400, { ok: false, error: 'Zahlung nicht bestätigt (bereits einer Bestellung zugeordnet)' });
    }
    if (paypalCap.erstattet) return send(res, 400, { ok: false, error: 'Diese Zahlung wurde bereits erstattet – bitte starte die Kasse neu.' });
    // Preisgarantie: gleicher Warenkorb + Gutschein wie bei „Jetzt kaufen“ und genau der damals berechnete Betrag eingezogen
    const pend = paypalPending.get(ppId);
    if (pend && pend.hash === kasseHash(data.items, data.couponCode) && paypalCap.amount === pend.totals.total.toFixed(2) && paypalCap.currency === settings.pricing.currency) garantie = pend;
    // Die Reservierung dieser Zahlung (seit dem Einzug fest) geht hier auf die Bestellung über bzw. endet mit der Erstattung — ohne
    // Garantie (anderer Warenkorb, Garantie abgelaufen) zählte sie bei der neuen Prüfung sonst gegen sich selbst. Bis zur Einlösung
    // der Bestellung unten (trackCouponUse, gleich fest) kein await: ein gleichzeitiger Einzug sieht den Platz nie frei.
    untrackCouponUse(`paypal:${ppId}`);
  }
  // Konto vor der Prüfung: ein eigener Partner-Code gilt nicht (Empfehlungsprogramm). Eine bezahlte PayPal-Kasse wird auch bei der
  // Code-Suche nie gebremst (bremseIp null) — sonst würde eine schon eingezogene Zahlung wegen der Bremse erstattet
  const account = userFromReq(req);
  const k = pruefeKasse(data, { garantie, accountId: account?.id || null, bremseIp: paypalCap ? null : clientIp(req) });
  if (k.error) {
    const body = { ok: false, error: k.error, ...(k.code ? { code: k.code, total: k.total } : {}), ...(k.lieferzeit ? { lieferzeit: k.lieferzeit } : {}), ...(k.feld ? { feld: k.feld } : {}) };
    return paypalCap ? kasseAbgelehntNachZahlung(res, ppId, paypalCap, k.status, body, k.customer) : send(res, k.status, body);
  }
  const { customer, totals } = k;
  if (paypalCap && (paypalCap.amount !== totals.total.toFixed(2) || paypalCap.currency !== settings.pricing.currency)) {
    return kasseAbgelehntNachZahlung(res, ppId, paypalCap, 400, { ok: false, error: 'Zahlung nicht bestätigt (Betrag weicht von der Bestellung ab)' }, customer);
  }
  // Guthaben-Gutschein: zwei gleichzeitige Bestellungen dürfen den Restwert nicht doppelt ausgeben — Prüfung und
  // Reservierung passieren ohne await dazwischen (PayPal ist schon bezahlt → dann nicht mehr abbrechen)
  const gc = totals.coupon ? couponByCode(totals.coupon.code) : null;
  if (gc && isGuthaben(gc) && !paypalCap && couponRest(gc, { email: customer.email }) + 0.005 < totals.coupon.off) {
    return send(res, 400, { ok: false, code: 'gutschein', error: `Gutschein „${gc.code}“ wurde inzwischen eingelöst – bitte prüf den Betrag in der Kasse.` });
  }
  // Gutschein mit Höchstzahl: höchstens HOECHSTZAHL_KASSE_IP_MAX neue Kundinnen (E-Mail-Adressen) je IP und Code und Stunde
  if (!paypalCap && gc?.maxEinloesungen > 0 && !isGuthaben(gc) && hoechstzahlGebremst(clientIp(req), gc, customer.email)) return send(res, 429, HOECHSTZAHL_GEBREMST(gc));
  if (!paypalCap) forgotLimited(kasseKey, KASSE_IP_MAX, STUNDE_MS);
  // neue Nummer, die es noch nicht gibt (synchron geprüft — ein vorhandener Ordner würde sonst überschrieben)
  let orderId;
  do orderId = newOrderId(); while (existsSync(path.join(ORDERS, orderId)));
  const createdAt = new Date().toISOString();
  // Einzug bei PayPal noch in Prüfung (PENDING): Bestellung wie bezahlt angelegt (Preisgarantie, Gutschein fest), aber paymentStatus
  // 'offen' mit order.paypalAusstehend — nicht in der Druckwarteschlange, nicht im Umsatz, bis der Admin „Zahlung eingegangen“ bucht
  const ausstehend = paypalCaptureAusstehend(paypalCap);
  const bezahlt = !!paypalCap && !ausstehend;
  // Einlösung sofort vermerken — per PayPal eingezogen schon fest (zahlungFest: Betrag, Zahlungsart, ausstehend wie an der Bestellung),
  // denn die Reservierung der Zahlung ist oben schon gelöst: Ein gleichzeitiger Einzug einer zweiten Zahlung (paypalEinzugSperre) muss
  // sie während der awaits bis writeOrder als fest sehen, sonst bekäme er den letzten Platz bzw. das Guthaben noch einmal
  if (totals.coupon) {
    trackCouponUse({ orderId, coupon: totals.coupon, status: 'neu', createdAt, payment: paypalCap ? 'paypal' : 'vorkasse', paymentStatus: bezahlt ? 'bezahlt' : 'offen',
      total: totals.total, ...(ausstehend ? { paypalAusstehend: { grund: paypalCap.grund || '', seit: paypalCap.capturedAt } } : {}), customer });
  }
  if (paypalCap) { paypalCap.usedBy = orderId; paypalVerbraucht.add(ppId); paypalPending.delete(ppId); await saveCaptures(); }
  await mkdir(path.join(ORDERS, orderId), { recursive: true });
  // Empfehlungsprogramm: Partner-Code im Gutscheinfeld (zuletzt bewusst eingegeben) geht vor dem gemerkten ?ref-Code; der ?ref-Code aus
  // dem Browser wird hier erneut geprüft (gültiger Link, nicht der Besteller selbst) → order.empfehlung = { code, userId, quelle }
  const empfehlung = totals.empfehlung?.userId ? { code: totals.empfehlung.code, userId: totals.empfehlung.userId, quelle: 'code' }
    : empfehlungAusKasse(data.empfehlung, { account, customer, quelle: data.empfehlungQuelle });
  const order = {
    orderId,
    // Zugriffsschlüssel für Rechnung, Gutschrift und Modelldateien (siehe orderZugriff) — geht nur an die Kasse zurück
    accessKey: newAccessKey(),
    // Kasse aus einem Shop-Tab von vor der Umstellung (cart.js schickt mitSchluessel noch nicht): Upload und Abschluss
    // dort ohne Schlüssel, damit die Bestellung nicht hängen bleibt — die Belege schützt der Schlüssel trotzdem
    ...(data.mitSchluessel === true ? {} : { kasseOhneSchluessel: true }),
    userId: account?.id || null,
    createdAt,
    status: 'neu',
    payment: paypalCap ? 'paypal' : 'vorkasse',
    paymentStatus: bezahlt ? 'bezahlt' : 'offen',
    paidAt: bezahlt ? paypalCap.capturedAt : null,
    paypalOrderId: paypalCap ? ppId : null,
    // { grund (status_details.reason von PayPal), seit } — Hinweis in Admin, Bestätigung, Rechnung und Danke-Ansicht (paypalPrueft)
    ...(ausstehend ? { paypalAusstehend: { grund: paypalCap.grund || '', seit: paypalCap.capturedAt } } : {}),
    customer,
    lines: totals.lines.map((l, i) => ({
      // Gravur und Farbname ohne Steuer-/Formatzeichen (positionSauber); stlFile unten nach dem Text, wie ihn der Browser hatte
      product: l.product, qty: l.qty, saucer: l.product !== 'lampe' && !!l.saucer, config: positionSauber(l).config,
      // Design-Code der Zeile (Warenkorb schickt ihn mit) — für Druckzettel, Admin, Rechnung und Nachbestellung; nur in Normalform. Lampenschirme haben
      // keinen (ihre Kurzform steht im Link /lampen?s=…)
      code: l.product !== 'lampe' && typeof l.code === 'string' && /^[A-Z0-9]{4,20}$/.test(normalizeCode(l.code)) ? normalizeCode(l.code) : null,
      color: l.color, colorName: positionSauber(l).colorName, unit: l.unit, off: l.off, line: l.line, parts: l.parts,
      // Anteil der Zeile an den Set-Rabatten (computeTotals) — Grundlage für Provision und Erstattung; fehlt ohne Set-Rabatt
      ...(l.setOff > 0 ? { setOff: l.setOff } : {}),
      // Aktion: uvp = Normalpreis (Preis vor der Aktion, Feldname historisch), Prozent und Ersparnis je Stück — 0 wenn die Zeile nicht reduziert war;
      // aktionName/aktionId = die Aktion, die für diese Zeile galt (bei mehreren gleichzeitigen je Zeile verschieden)
      uvp: l.uvp, aktionProzent: l.aktionProzent, aktionBetrag: l.aktionBetrag, aktionName: l.aktionName ?? null, aktionId: l.aktionId ?? null,
      // Bezugspreis wie in der Kasse (aktionsBezug) — Rechnung und Mails nennen Prozent/Ersparnis nur damit
      ...(l.aktionProzent > 0 && l.aktionRef !== undefined ? { aktionRef: l.aktionRef } : {}),
      // Farbschrift: Name der Schriftfarbe zum Bestellzeitpunkt (Rechnung, Mails, Admin — nicht die interne Kennung)
      ...(String(l.config?.text || '').trim() && l.config?.textStyle === 'farbe' ? { textColorName: colorByRef(l.config.textColor, null)?.name || null } : {}),
      // Farbschrift (zweites Filament) kommt als 3MF mit zwei Teilen, sonst STL
      stlFile: `modell-${i + 1}-${l.product}.${(String(l.config?.text || '').trim() && l.config?.textStyle === 'farbe') ? '3mf' : 'stl'}`,
      // Entwürfe-Galerie: { id, ownerUserId } nur, wenn die Position unverändert einem freigegebenen Eintrag entspricht (galerieZeile prüft
      // die mitgeschickte galerieId gegen dessen Design-Code) — Grundlage für die Galerie-Provision (Empfehlungsprogramm) und „bestellt“
      ...((g) => (g ? { galerie: g } : {}))(galerieZeile(l)),
    })),
    subtotal: totals.subtotal,
    // Set-Rabatte (Admin → Startseite → Sets): [{ id, name, anzahl, off }] und Summe — nur, wenn ein Set etwas spart (Rechnung, Mails, Admin, CSV)
    ...(totals.setRabatt > 0 ? { sets: totals.sets, setRabatt: totals.setRabatt } : {}),
    coupon: totals.coupon, shipping: totals.shipping, total: totals.total,
    // Lieferzeit der Bestellung zum Zeitpunkt der Bestellung = längste Lieferzeit ihrer Positionen (Körperfarbe, bei Farbschrift auch die
    // Schriftfarbe; ohne eigene Lieferzeit die allgemeine) — Bestätigung, Rechnung und „Erneut senden“ nennen genau diese
    lieferzeit: k.lieferzeit || lieferzeitDerZeilen(totals.lines),
    // Gesonderte Vereinbarung in der Kasse (Wasser/Standfestigkeit, § 476 Abs. 1 Satz 2 BGB): Zeitpunkt als Nachweis — Pflicht
    // (pruefeKasse); bei PayPal der Zeitpunkt vor der Zahlung (/api/paypal/create)
    beschaffenheitBestaetigt: garantie?.beschaffenheitAt || createdAt,
    // Wortlaut der Häkchen: lib/produkthinweise.js BESCHAFFENHEIT_TEXTE[Fassung] bzw. BESCHAFFENHEIT_LAMPE_TEXTE[Fassung] — je nach Inhalt
    ...((n) => ({ ...(n.vase ? { beschaffenheitFassung: BESCHAFFENHEIT_FASSUNG } : {}), ...(n.lampe ? { beschaffenheitLampe: BESCHAFFENHEIT_LAMPE_FASSUNG } : {}) }))(beschaffenheitNoetig(totals.lines)),
    aktionen: totals.aktionen,   // [{ id, name, prozent, ersparnis, produkte, muster }] je betroffener Aktion (nach Ersparnis absteigend)
    aktion: totals.aktion,       // aktionen[0] | null (Kompatibilität)
    invoiceNo: null, filesComplete: false,
    trackingNo: '', adminNote: '',
    ...(empfehlung ? { empfehlung } : {}),   // { code, userId, quelle } — Provision entsteht erst beim Abschluss (provisionenFesthalten)
  };
  // Nichts zu zahlen (Gutschein/Guthaben deckt alles): bezahlt erst mit dem Abschluss (rechnungFesthalten) — bis dahin ist es
  // eine offene Kasse wie jede andere (nicht in der Druckwarteschlange, eine abgebrochene wird aufgeräumt)
  await writeOrder(order);
  // accessKey: Upload und Abschluss schicken ihn als x-order-key mit (Links auf Rechnung/Modelle tragen ihn als ?k=)
  send(res, 200, { ok: true, orderId, accessKey: order.accessKey, itemCount: order.lines.length, total: order.total });
}

// ---------------------------------------------------------------------------
// Druckdateien: Seit dem 04.12.2026 lädt die Kasse keine Druckdateien mehr hoch — die Bestellung trägt nur die Gestaltung (config,
// Design-Code), die der Server prüft; die STL/3MF erzeugt der Admin daraus in seinem eigenen Browser (Admin → Bestellung → „STL
// erzeugen“, derselbe Code wie der Konfigurator). So landet nie eine Datei aus fremder Hand auf dem Druck-Rechner.
// PUT /api/order/<ID>/stl/<i> bleibt für Shop-Tabs von vor der Umstellung (cart.js lädt dort noch hoch): Der Körper wird gelesen und
// verworfen, die Antwort ist 200 — nichts wird gespeichert. Grenzen wie bisher: Schlüssel (404), MAX_STL (413), UPLOAD_IP_BYTES je IP
// und Stunde (429). Ältere Bestellungen behalten ihre hochgeladenen Dateien (Admin lädt sie weiter herunter).
// ---------------------------------------------------------------------------
const MIN_FREI = 1024 ** 3;   // 1 GB muss frei bleiben (Bestellungen, Einstellungen, Mailserver auf derselben Platte)
const UPLOAD_ZEIT_MS = 15 * 60e3;   // ganze Anfrage (server.requestTimeout): 126 MB brauchen bei 1,2 Mbit/s Upload knapp 15 Minuten
const SPEICHER_KNAPP = 5 * 1024 ** 3;   // darunter löscht das Aufräumen Druckdateien nie abgeschlossener Kassen schon nach 1 Stunde (Altbestand)
const uploadMengen = new Map();   // IP → [{ t, n }] (Bytes je Upload, Fenster 1 Stunde; laufende Uploads zählen ab dem Start mit)
let speicherZuletzt = null;   // freie Bytes bei der letzten Messung (Upload, Start, stündlich) — Hinweis im Admin unter 2 GB
async function speicherFrei() {
  try { const st = await statfs(ORDERS); speicherZuletzt = st.bavail * st.bsize; } catch (err) { console.error('Freier Speicher nicht ermittelbar:', err?.message || err); return null; }
  return speicherZuletzt;
}
/** Bytes der IP in der letzten Stunde (mit eintrag: diesen Upload dazunehmen — sein n wächst beim Lesen mit) */
function uploadMenge(ip, eintrag = null) {
  const now = Date.now();
  const liste = (uploadMengen.get(ip) || []).filter((e) => now - e.t < STUNDE_MS);
  if (eintrag) liste.push(eintrag);
  uploadMengen.delete(ip);
  if (liste.length) uploadMengen.set(ip, liste);
  while (uploadMengen.size > BREMSE_MAX_JE_ART) uploadMengen.delete(uploadMengen.keys().next().value);   // eine IP = ein Schlüssel
  return liste.reduce((s, e) => s + e.n, 0);
}
/** Abgebrochener oder abgelehnter Upload: belegt nichts auf der Platte → zählt nicht */
function uploadFrei(ip, eintrag) {
  const liste = uploadMengen.get(ip) || [];
  if (liste.includes(eintrag)) liste.splice(liste.indexOf(eintrag), 1);
}
// Nur mit Schlüssel (x-order-key) — sonst 404 wie bei einer unbekannten Bestellung (siehe orderZugriff)
async function handleStlUpload(req, res, id, idx, url) {
  let order = null;
  try { order = await readOrder(id); } catch { order = null; }
  const z = orderZugriff(req, url, order, kasseOffen);
  // Antwort vor dem Lesen des Körpers: Verbindung danach schließen, statt den Rest (bis 190 MB) anzunehmen
  const ablehnen = (code, body) => { res.setHeader('Connection', 'close'); return send(res, code, body); };
  if (z !== 'ok') return z === 'gesperrt' ? ablehnen(429, TOO_MANY) : ablehnen(404, { ok: false, error: 'Bestellung unbekannt' });
  const i = parseInt(idx, 10);
  if (!(i >= 0 && i < order.lines.length)) return ablehnen(400, { ok: false, error: 'Ungültiger Index' });
  const laenge = Number(req.headers['content-length']);
  if (laenge > MAX_STL) return ablehnen(413, { ok: false, error: 'Die Druckdatei ist zu groß.' });
  const ip = clientIp(req);
  const anteil = { t: Date.now(), n: laenge || 0 };
  if (uploadMenge(ip, anteil) > UPLOAD_IP_BYTES) { uploadFrei(ip, anteil); return ablehnen(429, GEBREMST()); }
  let size = 0, fertig = false;
  const ende = (code, body) => { if (fertig) return; fertig = true; if (code !== 200) uploadFrei(ip, anteil); if (code === 200) send(res, 200, body); else if (code) ablehnen(code, body); };
  req.on('data', (c) => {
    size += c.length;
    if (size > MAX_STL) { ende(413, { ok: false, error: 'Die Druckdatei ist zu groß.' }); return; }
    if (size > anteil.n) { anteil.n = size; if (uploadMenge(ip) > UPLOAD_IP_BYTES) ende(429, GEBREMST()); }
  });
  req.on('end', () => ende(200, { ok: true, bytes: 0 }));
  req.on('close', () => { if (!req.complete) ende(); });
  req.on('error', () => ende());
  req.resume();
}

// Idempotent: ein zweiter Aufruf (Retry, Doppelklick, Dritte) liefert nur noch die Rechnungsdaten —
// keine neue Rechnungsnummer, kein erneutes Schreiben, keine zweite Bestätigungsmail
async function handleComplete(req, res, id, url) {
  let order;
  const release = await lockOrder(id);
  try {
    try { order = await readOrder(id); } catch { order = null; }
    const z = orderZugriff(req, url, order, kasseOffen);
    if (z !== 'ok') return z === 'gesperrt' ? send(res, 429, TOO_MANY) : send(res, 404, { ok: false, error: 'Bestellung unbekannt' });
    if (order.completedAt) return send(res, 200, { ok: true, invoiceUrl: orderFileUrl(order, 'rechnung.html'), invoicePdfUrl: orderFileUrl(order, 'rechnung.pdf'), invoiceNo: order.invoiceNo, ...dankeAngaben(order) });
    // Guthaben (Reservierung einer offenen Kasse gilt nur GUTHABEN_RESERVIERUNG_MS) bzw. Gutschein mit Höchstzahl (eigene parallele
    // Kassen zählen beim Anlegen nicht mit): inzwischen anderweitig eingelöst → nicht abschließen (keine Rechnung), als abgebrochen
    // stornieren. Geprüft hier (früh, ohne Upload-Prüfung) und noch einmal unmittelbar vor der Rechnungsnummer (siehe unten).
    const abbrechen = async (sperre) => {
      setOrderStatus(order, 'storniert', sperre.note, 'system');
      await writeOrder(order);
      return send(res, 409, { ok: false, code: sperre.code, error: sperre.error });
    };
    const sperre = einloesungGesperrt(order);
    if (sperre) return await abbrechen(sperre);
    if (order.status === 'storniert') return send(res, 409, { ok: false, error: 'Diese Bestellung wurde storniert – bitte starte die Kasse neu.' });
    // Rechnung ohne Druckdateien (die erzeugt der Admin aus der Gestaltung, siehe handleStlUpload)
    if (!order.invoiceNo) {
      // Unmittelbar vor der Nummer noch einmal — ab hier ohne await bis zum Vormerken: zwei gleichzeitige Abschlüsse mit
      // demselben Einmal-Code (zwei Kassen derselben Kundin) sehen sich so gegenseitig, nur einer bekommt eine Rechnung
      const sperreJetzt = einloesungGesperrt(order);
      if (sperreJetzt) return await abbrechen(sperreJetzt);
      order.invoiceNo = nextBelegNr('invoicePrefix', 'nextInvoice', DEFAULT_SETTINGS.invoicePrefix);
      trackCouponUse(order);   // Einlösung fest vormerken (invoiceNo gesetzt), bevor rechnungFesthalten auf die Platte wartet
      try { await rechnungFesthalten(order); } catch (err) {
        // nicht gespeichert: Vormerkung auf den gespeicherten Stand zurücknehmen (Nummer gibt rechnungFesthalten selbst frei)
        try { trackCouponUse(await readOrder(id)); } catch { untrackCouponUse(id); }
        throw err;
      }
    } else if (!order.steuer) steuerDerRechnung(order);
    order.filesComplete = true;   // abgeschlossen: die Gestaltung ist fest (Feldname historisch — früher die hochgeladenen Druckdateien)
    // Eine ausgestellte Rechnung wird nie neu geschrieben (GoBD) — ältere Bestellungen ohne completedAt behalten ihre Datei
    const invoiceFile = path.join(ORDERS, id, 'rechnung.html');
    if (!existsSync(invoiceFile)) await writeFileAtomic(invoiceFile, invoiceHTML(order));
    // Empfehlungsprogramm: Provision je Position mit Satz und Grundlage von jetzt festhalten (auch nach einem abgebrochenen Abschluss)
    if (order.provisionen === undefined) provisionenFesthalten(order);
    order.completedAt = order.invoiceAt || new Date().toISOString();   // = Rechnungsdatum auf dem Beleg
    await writeOrder(order);
  } finally { release(); }
  console.log(`📦 Bestellung ${id} – ${order.lines.length} Position(en), ${money(order.total)}, ${order.payment} (${order.customer.name})`);
  // invoicePdfUrl: PDF-Fassung (entsteht beim ersten Abruf bzw. mit der Bestätigungsmail; scheitert sie → Weiterleitung auf die HTML-Fassung)
  send(res, 200, { ok: true, invoiceUrl: orderFileUrl(order, 'rechnung.html'), invoicePdfUrl: orderFileUrl(order, 'rechnung.pdf'), invoiceNo: order.invoiceNo, ...dankeAngaben(order) });
  await runHook('orderCompleted', order);
}
/**
 * Angaben für die Danke-Ansicht der Kasse (Antwort von /complete, nur mit dem Schlüssel der Bestellung): zuZahlen (= order.total),
 * gesamtbetrag (mit Guthaben-Anteil, wie auf der Rechnung) und bei offener Vorkasse die Bankverbindung mit Verwendungszweck
 * (Bestellnummer) aus denselben Einstellungen wie die Rechnung, dazu die Lieferzeit der Bestellung; paypalPruefung, wenn PayPal den Einzug
 * noch prüft (nie eine Bankverbindung bei PayPal). Ältere Kassen-Tabs lesen die Felder nicht.
 */
function dankeAngaben(order) {
  const zuZahlen = euro(order.total);
  const guth = guthabenDerBestellung(order);
  const out = { zuZahlen, gesamtbetrag: guth ? Math.round((zuZahlen + guth.off) * 100) / 100 : zuZahlen, zahlungsfristTage: ZAHLUNGSFRIST_TAGE, lieferzeit: bestellLieferzeitText(order, settings) };
  if (paypalPrueft(order)) out.paypalPruefung = true;   // PayPal prüft den Einzug noch — die Kasse sagt das statt „bezahlt“
  if (order.payment !== 'paypal' && zuZahlen > 0 && order.paymentStatus !== 'bezahlt') {
    const co = settings.company || {};
    const bank = { empfaenger: co.owner || co.name || '', iban: co.iban || '', bic: co.bic || '', bank: co.bank || '', verwendungszweck: order.orderId };
    if (String(bank.iban).trim()) out.bank = bank;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Admin-Benutzer: Routen (alle unter /api/admin/, hinter dem Wartungstor wie der ganze Admin) → true = beantwortet
//   ohne Anmeldung:  GET anmeldung-info · POST anmelden { email, passwort } · POST passkey/start · POST passkey/anmelden { challengeId, antwort }
//                    POST einladung { token } · einladung/passwort { token, passwort } · einladung/passkey/start { token } ·
//                    einladung/passkey/fertig { token, challengeId, antwort, name }
//   angemeldet:      GET ich · POST abmelden · ich/passwort { neu, alt | bestaetigung } · ich/passkey/start (frisch) · ich/passkey/fertig
//                    { challengeId, antwort, name } · ich/passkey/umbenennen { id, name } · ich/passkey/loeschen { id } ·
//                    ich/bestaetigen/start · ich/bestaetigen { alt | bestaetigung } (Sitzung wird frisch) · ich/sitzungen-beenden
//   nur Inhaber:     GET benutzer · POST benutzer/einladen { name, email, rolle } (frisch) · benutzer/erneut { id } (frisch) ·
//                    benutzer/aendern { id, name?, email?, rolle?, aktiv? } · benutzer/loeschen { id } · benutzer/passkey-widerrufen { id, passkeyId }
// Antworten mit Sitzung: { ok, sitzung: 's.<Token>', ich } — die Oberfläche schickt das Token danach im Kopf x-admin-key.
// „frisch“: höchstens ADMIN_FRISCH_MS nach Anmeldung oder Bestätigung, sonst 403 { code: 'bestaetigen' } (Kopf-Passwort gilt immer als frisch).
// Alle POSTs hier nur als JSON aus der eigenen Seite (fremdeAnfrage).
// ---------------------------------------------------------------------------
const ADMIN_GEBREMST = { ok: false, error: 'Zu viele Fehlversuche – bitte in 15 Minuten noch einmal versuchen.' };
const ZUGANG_POST = /^(anmelden|passkey\/(start|anmelden)|einladung(\/passwort|\/passkey\/(start|fertig))?|abmelden|ich\/.+|benutzer\/.+)$/;
async function adminZugangRoute(req, res, p) {
  const r = p.slice('/api/admin/'.length);
  const post = req.method === 'POST', get = req.method === 'GET';
  const ip = clientIp(req);
  const nein = (code, error, extra = {}) => { send(res, code, { ok: false, error, ...extra }); return true; };
  const ja = (body = {}) => { send(res, 200, { ok: true, ...body }); return true; };
  const rpInfo = () => { const rp = passkeyRp(req); return { passkey: rp ? { rpId: rp.rpId } : null, adresse: passkeyAdresse() }; };
  /** Anmeldung gelungen: Sitzung ausgeben, protokollieren, im Wartungsmodus die Freigabe des Browsers erneuern (Shop testen) */
  const angemeldet = (a, via, passkeyId = null) => {
    a.lastLoginAt = new Date().toISOString();
    saveAdmins().catch(speicherFehler('admins.json'));
    const sitzung = adminSitzungStarten(a, via, passkeyId);
    adminAnmeldeLog(true, via, ip, a);
    if (wartungAktiv()) res.setHeader('Set-Cookie', wartungCookie(req));
    return ja({ sitzung, ich: adminOeffentlich(a) });
  };
  const webauthnFehler = (err, code = 400) => { if (!(err instanceof WebAuthnFehler)) throw err; return nein(code, err.message, { grund: err.code }); };
  if (post && ZUGANG_POST.test(r)) { const f = fremdeAnfrage(req); if (f) return nein(f.status, f.error, { code: 'herkunft' }); }

  // --- ohne Anmeldung
  if (r === 'anmeldung-info' && get) return ja(rpInfo());
  if (r === 'anmelden' && post) {
    const b = await readJson(req, 16 * 1024);
    if (b.email != null && typeof b.email !== 'string') return nein(400, 'Ungültige Anfrage');
    const mail = nurText(b.email).trim().toLowerCase().slice(0, 254);
    const pw = typeof b.passwort === 'string' ? b.passwort.trim() : '';
    if (!pw) return nein(400, 'Bitte das Passwort eingeben.');
    const platz = adminFehlPlatz(ip);
    if (!platz) { res.setHeader('Retry-After', '900'); return nein(429, ADMIN_GEBREMST.error); }
    // ohne E-Mail: Haupt-Inhaber (wie bisher nur mit dem Admin-Passwort)
    const a = mail ? admins.find((x) => x.email && x.email === mail) : hauptInhaber();
    const pp = await pruefPlatz(ip);
    if (!pp) { platz.frei(); res.setHeader('Retry-After', '60'); return nein(503, UEBERLAST.error, { code: 'ueberlast' }); }
    let stimmt = false;
    try { stimmt = pw.length <= 200 && await pwHashStimmt(pw, a?.pwHash || SCHEIN_ADMIN_HASH, true) && !!a?.pwHash; } catch (err) {
      platz.frei();
      if (err?.code === 'ueberlast') { res.setHeader('Retry-After', '60'); return nein(503, UEBERLAST.error, { code: 'ueberlast' }); }
      throw err;
    } finally { pp(); }
    if (!stimmt) {
      platz.fehl();
      adminAnmeldeLog(false, 'Passwort', ip, a?.pwHash ? a : null, a ? 'falsches Passwort' : 'unbekannte E-Mail');
      return nein(401, mail ? 'E-Mail oder Passwort stimmt nicht.' : 'Das Passwort stimmt nicht.');
    }
    platz.frei();
    if (!a.aktiv) { adminAnmeldeLog(false, 'Passwort', ip, a, 'deaktiviert'); return nein(403, 'Dieser Zugang ist deaktiviert – bitte wende dich an den Inhaber.'); }
    return angemeldet(a, 'Passwort');
  }
  if (r === 'passkey/start' && post) {
    const rp = passkeyRp(req);
    if (!rp) return nein(400, passkeyNichtHier(), { code: 'kein-passkey' });
    if (forgotLimited(`admin-pk:${ip}`, PASSKEY_START_IP_MAX)) return nein(429, ADMIN_GEBREMST.error);
    const c = challengeAusgeben({ zweck: 'anmelden', rpId: rp.rpId, origins: rp.origins });
    return ja({ challengeId: c.id, optionen: anmeldeOptionen({ challenge: c.challenge, rpId: rp.rpId }) });
  }
  if (r === 'passkey/anmelden' && post) {
    const b = await readJson(req, 64 * 1024);
    if (adminGebremst(ip)) { res.setHeader('Retry-After', '900'); return nein(429, ADMIN_GEBREMST.error); }
    // Ohne gültige Challenge wird nichts geprüft (kein Schlüssel, keine Signatur) → kein Fehlversuch. Challenges gibt passkey/start nur
    // gebremst aus (PASSKEY_START_IP_MAX je IP); gezählt wird jede Antwort, die gegen einen gespeicherten Schlüssel geprüft wird.
    const c = challengeNehmen(b.challengeId, 'anmelden');
    if (!c) return nein(401, 'Anfrage abgelaufen oder schon benutzt – bitte noch einmal versuchen.', { grund: 'challenge' });
    const platz = adminFehlPlatz(ip);
    if (!platz) { res.setHeader('Retry-After', '900'); return nein(429, ADMIN_GEBREMST.error); }
    let t;
    try { t = passkeyAssertionPruefen(c, b.antwort); } catch (err) {
      if (!(err instanceof WebAuthnFehler)) { platz.frei(); throw err; }
      platz.fehl();
      adminAnmeldeLog(false, 'Passkey', ip, err.admin || null, err.code);
      return nein(401, err.message, { grund: err.code });
    }
    platz.frei();
    if (!t.admin.aktiv) { adminAnmeldeLog(false, 'Passkey', ip, t.admin, 'deaktiviert'); return nein(403, 'Dieser Zugang ist deaktiviert – bitte wende dich an den Inhaber.'); }
    return angemeldet(t.admin, 'Passkey', t.passkey.id);
  }
  if (r.startsWith('einladung') && ['einladung', 'einladung/passwort', 'einladung/passkey/start', 'einladung/passkey/fertig'].includes(r) && post) {
    const b = await readJson(req, 64 * 1024);
    const e = einladungPruefen(ip, b.token);
    if (e === 'gebremst') return nein(429, ADMIN_GEBREMST.error);
    if (!e) return nein(400, 'Dieser Einladungslink ist ungültig, abgelaufen oder schon benutzt – bitte lass dich noch einmal einladen.', { code: 'einladung' });
    if (r === 'einladung') return ja({ name: e.name, email: e.email, rolle: e.rolle, hatPasswort: !!e.pwHash, passkeys: e.passkeys.length, ...rpInfo() });
    if (r === 'einladung/passwort') {
      const f = adminPwRegel(b.passwort);
      if (f) return nein(400, f);
      const hash = await pwHash(b.passwort.trim());
      if (einladungPruefen(ip, b.token) !== e) return nein(400, 'Dieser Einladungslink wurde gerade schon benutzt.', { code: 'einladung' });
      e.pwHash = hash;
      e.einladung = null;
      adminSitzungenBeenden(e.id);
      if (e === hauptInhaber()) { adminHashSpiegeln(); adminStandardPw = false; }
      adminCache.clear();
      await saveAdmins();
      console.log(`👤 Admin-Zugang eingerichtet: „${e.name}“ (${e.rolle}) hat ein Passwort gesetzt`);
      return angemeldet(e, 'Einladung');
    }
    const rp = passkeyRp(req);
    if (!rp) return nein(400, passkeyNichtHier(), { code: 'kein-passkey' });
    if (r === 'einladung/passkey/start') {
      if (forgotLimited(`admin-pk:${ip}`, PASSKEY_START_IP_MAX)) return nein(429, ADMIN_GEBREMST.error);
      const c = challengeAusgeben({ zweck: 'einladung', adminId: e.id, rpId: rp.rpId, origins: rp.origins });
      return ja({ challengeId: c.id, optionen: registrierungsOptionen({ challenge: c.challenge, rpId: rp.rpId, rpName: `${BRAND} Admin`, benutzer: e, ausschliessen: e.passkeys }) });
    }
    const c = challengeNehmen(b.challengeId, 'einladung');
    if (!c || c.adminId !== e.id) return nein(400, 'Anfrage abgelaufen oder schon benutzt – bitte noch einmal versuchen.', { grund: 'challenge' });
    let pk;
    try { pk = passkeyRegistrieren(e, c, b.antwort, nurText(b.name)); } catch (err) { return webauthnFehler(err); }
    e.einladung = null;
    adminSitzungenBeenden(e.id);
    await saveAdmins();
    console.log(`👤 Admin-Zugang eingerichtet: „${e.name}“ (${e.rolle}) hat den Passkey „${pk.name}“ angelegt`);
    return angemeldet(e, 'Einladung', pk.id);
  }

  // --- angemeldet
  const ichRoute = r === 'ich' || r.startsWith('ich/') || r === 'abmelden';
  const benutzerRoute = r === 'benutzer' || r.startsWith('benutzer/');
  if (!ichRoute && !benutzerRoute) return false;
  const ich = adminVon(req), info = adminAnfragen.get(req);
  if (!ich) return nein(401, 'Nicht angemeldet');
  /** Sitzung frisch (kurz nach Anmeldung oder Bestätigung)? Das Kopf-Passwort beweist sich bei jeder Anfrage neu */
  const frisch = () => info.via === 'kopf' || Math.max(info.daten?.createdAt || 0, info.daten?.bestaetigtAt || 0) > Date.now() - ADMIN_FRISCH_MS;
  const frischVerlangt = () => nein(403, 'Bitte kurz bestätigen, dass du es bist (Passwort oder Passkey) – danach geht das 10 Minuten lang ohne Nachfrage.',
    { code: 'bestaetigen', hatPasswort: !!ich.pwHash, passkeys: ich.passkeys.length });
  /**
   * Frische Bestätigung prüfen — { bestaetigung: { challengeId, antwort } } (eigener Passkey, Challenge aus ich/bestaetigen/start) oder
   * { alt } (aktuelles Passwort, zählt in der Admin-Bremse) → true = abgelehnt (Antwort ist schon raus), false = bestätigt
   */
  const bestaetigungAbgelehnt = async (b) => {
    if (b.bestaetigung && typeof b.bestaetigung === 'object') {
      const c = challengeNehmen(b.bestaetigung.challengeId, 'bestaetigen');
      try { passkeyAssertionPruefen(c && c.adminId === ich.id ? c : null, b.bestaetigung.antwort, ich); } catch (err) { return webauthnFehler(err); }
      return false;
    }
    if (!ich.pwHash) return nein(400, 'Bitte mit deinem Passkey bestätigen.');
    const platz = adminFehlPlatz(ip);
    if (!platz) return nein(429, ADMIN_GEBREMST.error);
    const pp = await pruefPlatz(ip);
    if (!pp) { platz.frei(); return nein(503, UEBERLAST.error, { code: 'ueberlast' }); }
    let ok = false;
    try { ok = typeof b.alt === 'string' && b.alt.trim().length <= 200 && await pwHashStimmt(b.alt.trim(), ich.pwHash, true); } catch (err) {
      platz.frei();
      if (err?.code === 'ueberlast') return nein(503, UEBERLAST.error, { code: 'ueberlast' });
      throw err;
    } finally { pp(); }
    if (!ok) { platz.fehl(); return nein(400, 'Das aktuelle Passwort stimmt nicht.', { feld: 'alt' }); }
    platz.frei();
    return false;
  };
  if (r === 'ich' && get) return ja({ ich: adminOeffentlich(ich), via: info.via, haupt: ich === hauptInhaber(), ...rpInfo() });
  if (r === 'abmelden' && post) {
    if (info.via === 'sitzung' && Object.hasOwn(adminSitzungen, info.sitzung)) { delete adminSitzungen[info.sitzung]; await saveAdminSitzungen(); }
    return ja();
  }
  if (r === 'ich/sitzungen-beenden' && post) {
    const n = adminSitzungenBeenden(ich.id);
    if (ich === hauptInhaber()) adminCache.clear();
    console.log(`🔐 Admin: „${ich.name}“ hat alle eigenen Sitzungen beendet (${n})`);
    return ja({ beendet: n });
  }
  if (r === 'ich/bestaetigen' && post) {
    const b = await readJson(req, 64 * 1024);
    if (await bestaetigungAbgelehnt(b)) return true;
    if (info.daten) { info.daten.bestaetigtAt = Date.now(); saveAdminSitzungen().catch(speicherFehler('admin-sitzungen.json')); }
    await saveAdmins();   // Passkey-Zähler
    return ja({ frischBis: new Date(Date.now() + ADMIN_FRISCH_MS).toISOString() });
  }
  if (r === 'ich/passkey/start' || r === 'ich/bestaetigen/start') {
    if (!post) return false;
    if (r === 'ich/passkey/start' && !frisch()) return frischVerlangt();
    const rp = passkeyRp(req);
    if (!rp) return nein(400, passkeyNichtHier(), { code: 'kein-passkey' });
    if (forgotLimited(`admin-pk:${ip}`, PASSKEY_START_IP_MAX)) return nein(429, ADMIN_GEBREMST.error);
    if (r === 'ich/bestaetigen/start') {
      if (!ich.passkeys.length) return nein(400, 'Du hast noch keinen Passkey – bitte mit dem aktuellen Passwort bestätigen.');
      const c = challengeAusgeben({ zweck: 'bestaetigen', adminId: ich.id, rpId: rp.rpId, origins: rp.origins });
      return ja({ challengeId: c.id, optionen: anmeldeOptionen({ challenge: c.challenge, rpId: rp.rpId, erlaubt: ich.passkeys }) });
    }
    const c = challengeAusgeben({ zweck: 'registrieren', adminId: ich.id, rpId: rp.rpId, origins: rp.origins });
    return ja({ challengeId: c.id, optionen: registrierungsOptionen({ challenge: c.challenge, rpId: rp.rpId, rpName: `${BRAND} Admin`, benutzer: ich, ausschliessen: ich.passkeys }) });
  }
  if (r === 'ich/passkey/fertig' && post) {
    const b = await readJson(req, 64 * 1024);
    const c = challengeNehmen(b.challengeId, 'registrieren');
    if (!c || c.adminId !== ich.id) return nein(400, 'Anfrage abgelaufen oder schon benutzt – bitte noch einmal versuchen.', { grund: 'challenge' });
    let pk;
    try { pk = passkeyRegistrieren(ich, c, b.antwort, nurText(b.name)); } catch (err) { return webauthnFehler(err); }
    await saveAdmins();
    console.log(`🔐 Admin: „${ich.name}“ hat den Passkey „${pk.name}“ hinzugefügt`);
    return ja({ passkey: passkeyOeffentlich(pk), ich: adminOeffentlich(ich) });
  }
  if ((r === 'ich/passkey/umbenennen' || r === 'ich/passkey/loeschen') && post) {
    const b = await readJson(req, 16 * 1024);
    const pk = ich.passkeys.find((x) => x.id === b.id);
    if (!pk) return nein(404, 'Diesen Passkey gibt es nicht (mehr).');
    if (r === 'ich/passkey/umbenennen') {
      const name = oneLine(nurText(b.name), 60);
      if (!name) return nein(400, 'Bitte einen Namen eingeben.');
      pk.name = name;
    } else {
      if (!ich.pwHash && ich.passkeys.length === 1) return nein(400, 'Das ist deine einzige Anmeldung – lege vorher ein Passwort oder einen weiteren Passkey an.');
      ich.passkeys = ich.passkeys.filter((x) => x !== pk);
      // mit diesem Passkey geöffnete Sitzungen enden (verlorenes Gerät) — die eigene, gerade benutzte bleibt
      const n = adminSitzungenBeenden(ich.id, info.sitzung || null, pk.id);
      console.log(`🔐 Admin: „${ich.name}“ hat den Passkey „${pk.name}“ gelöscht${n ? ` (${n} Sitzung${n === 1 ? '' : 'en'} damit beendet)` : ''}`);
    }
    await saveAdmins();
    return ja({ ich: adminOeffentlich(ich) });
  }
  if (r === 'ich/passwort' && post) {
    const b = await readJson(req, 64 * 1024);
    const f = adminPwRegel(b.neu);
    if (f) return nein(400, f);
    // mit dem aktuellen Passwort oder einer frischen Passkey-Bestätigung (nur eigene Passkeys)
    if (await bestaetigungAbgelehnt(b)) return true;
    ich.pwHash = await pwHash(b.neu.trim());
    const n = adminSitzungenBeenden(ich.id, info.via === 'sitzung' ? info.sitzung : null);
    if (ich === hauptInhaber()) { adminHashSpiegeln(); adminStandardPw = false; }
    adminCache.clear();
    await saveAdmins();
    console.log(`🔐 Admin: „${ich.name}“ hat das eigene Passwort geändert (${n} andere Sitzung${n === 1 ? '' : 'en'} beendet)`);
    return ja({ beendet: n, ich: adminOeffentlich(ich) });
  }
  if (!benutzerRoute) return false;

  // --- Benutzerverwaltung (nur Inhaber — NUR_INHABER prüft schon oben, hier noch einmal)
  if (ich.rolle !== 'inhaber') return nein(403, NUR_INHABER_FEHLER.error, { code: 'rolle' });
  const haupt = hauptInhaber();
  if (r === 'benutzer' && get) {
    return ja({
      benutzer: admins.map((a) => ({ ...adminOeffentlich(a), ich: a === ich, haupt: a === haupt })),
      mailAktiv: !!mailer.config().active, wartung: wartungAktiv(), einladungStunden: EINLADUNG_STUNDEN, ...rpInfo(),
    });
  }
  if (!post) return false;
  const b = await readJson(req, 16 * 1024);
  const mailOk = (m) => isEmail(m) && m.length <= 254;
  // neue Zugänge (Einladungslink) nur aus einer frischen Sitzung
  if ((r === 'benutzer/einladen' || r === 'benutzer/erneut') && !frisch()) return frischVerlangt();
  if (r === 'benutzer/einladen') {
    const name = oneLine(nurText(b.name), 60), email = nurText(b.email).trim().toLowerCase();
    if (name.length < 2) return nein(400, 'Bitte einen Namen eingeben (mindestens 2 Zeichen).', { feld: 'name' });
    if (!mailOk(email)) return nein(400, 'Bitte eine gültige E-Mail-Adresse angeben.', { feld: 'email' });
    if (!ADMIN_ROLLEN.includes(b.rolle)) return nein(400, 'Rolle muss „inhaber“ oder „admin“ sein.', { feld: 'rolle' });
    if (admins.some((a) => a.email === email)) return nein(400, 'Für diese E-Mail-Adresse gibt es schon einen Zugang.', { feld: 'email' });
    if (forgotLimited(`admin-einladen:${ich.id}`, 30, STUNDE_MS)) return nein(429, 'Zu viele Einladungen – bitte in einer Stunde noch einmal.');
    const a = adminNormal({ name, email, rolle: b.rolle, pwHash: null, passkeys: [], aktiv: true });
    admins.push(a);
    const link = einladungAusstellen(a, ich);
    await saveAdmins();
    const mail = await einladungSenden(a, ich, link);
    console.log(`👤 Admin-Benutzer „${a.name}“ (${a.rolle}) eingeladen von „${ich.name}“ – Einladungsmail: ${mail.status}`);
    return ja({ benutzer: adminOeffentlich(a), link, mail });
  }
  const a = admins.find((x) => x.id === b.id);
  if (!a) return nein(404, 'Diesen Benutzer gibt es nicht (mehr).');
  if (r === 'benutzer/erneut') {
    if (!a.aktiv) return nein(400, 'Der Zugang ist deaktiviert – bitte erst aktivieren.');
    if (!mailOk(a.email)) return nein(400, 'Für diesen Zugang ist keine gültige E-Mail-Adresse eingetragen – bitte erst unter „Bearbeiten“ ergänzen.');
    if (forgotLimited(`admin-einladen:${ich.id}`, 30, STUNDE_MS)) return nein(429, 'Zu viele Einladungen – bitte in einer Stunde noch einmal.');
    const link = einladungAusstellen(a, ich);
    await saveAdmins();
    const mail = await einladungSenden(a, ich, link);
    console.log(`👤 Admin-Benutzer „${a.name}“: neue Einladung von „${ich.name}“ (frühere Links ungültig) – Einladungsmail: ${mail.status}`);
    return ja({ benutzer: adminOeffentlich(a), link, mail });
  }
  if (r === 'benutzer/aendern') {
    const neu = { name: a.name, email: a.email, rolle: a.rolle, aktiv: a.aktiv };
    if (b.name !== undefined) { neu.name = oneLine(nurText(b.name), 60); if (neu.name.length < 2) return nein(400, 'Bitte einen Namen eingeben (mindestens 2 Zeichen).', { feld: 'name' }); }
    if (b.email !== undefined) {
      neu.email = nurText(b.email).trim().toLowerCase();
      if (!mailOk(neu.email)) return nein(400, 'Bitte eine gültige E-Mail-Adresse angeben.', { feld: 'email' });
      if (admins.some((x) => x !== a && x.email === neu.email)) return nein(400, 'Für diese E-Mail-Adresse gibt es schon einen Zugang.', { feld: 'email' });
    }
    if (b.rolle !== undefined) { if (!ADMIN_ROLLEN.includes(b.rolle)) return nein(400, 'Rolle muss „inhaber“ oder „admin“ sein.'); neu.rolle = b.rolle; }
    if (b.aktiv !== undefined) { if (typeof b.aktiv !== 'boolean') return nein(400, 'aktiv muss true oder false sein.'); neu.aktiv = b.aktiv; }
    if (a.rolle === 'inhaber' && a.aktiv && !(neu.rolle === 'inhaber' && neu.aktiv) && aktiveInhaber() <= 1) return nein(400, 'Es muss immer mindestens ein aktiver Inhaber bleiben.', { code: 'letzter-inhaber' });
    if (a === ich && (neu.rolle !== a.rolle || neu.aktiv !== a.aktiv)) return nein(400, 'Deine eigene Rolle und deinen eigenen Zugang änderst du nicht selbst – so sperrst du dich nicht versehentlich aus.', { code: 'selbst' });
    // Eine offene Einladung ging an die bisherige Adresse: Bei neuer E-Mail (Tippfehler korrigiert) oder Deaktivieren verfällt sie —
    // sonst richtete sich, wer die Mail an die alte Adresse bekam, den Zugang ein (auch nach erneutem Aktivieren)
    const einladungWeg = !!a.einladung && (neu.email !== a.email || !neu.aktiv);
    const was = [neu.name !== a.name && `Name „${a.name}“ → „${neu.name}“`, neu.email !== a.email && 'E-Mail geändert', neu.rolle !== a.rolle && `Rolle ${a.rolle} → ${neu.rolle}`,
      neu.aktiv !== a.aktiv && (neu.aktiv ? 'aktiviert' : 'deaktiviert'), einladungWeg && 'offene Einladung verworfen'].filter(Boolean);
    Object.assign(a, neu);
    if (einladungWeg) a.einladung = null;
    if (!a.aktiv) adminSitzungenBeenden(a.id);
    adminHashSpiegeln();   // anderer Haupt-Inhaber? → settings.adminKeyHash folgt
    await saveAdmins();
    if (was.length) console.log(`👤 Admin-Benutzer „${a.name}“: ${was.join(', ')} (von „${ich.name}“)`);
    return ja({ benutzer: adminOeffentlich(a), einladungVerworfen: einladungWeg });
  }
  if (r === 'benutzer/loeschen') {
    if (a.rolle === 'inhaber' && a.aktiv && aktiveInhaber() <= 1) return nein(400, 'Es muss immer mindestens ein aktiver Inhaber bleiben.', { code: 'letzter-inhaber' });
    if (a === ich) return nein(400, 'Dich selbst kannst du hier nicht löschen.', { code: 'selbst' });
    admins = admins.filter((x) => x !== a);
    adminSitzungenBeenden(a.id);
    adminHashSpiegeln();
    await saveAdmins();
    console.log(`👤 Admin-Benutzer „${a.name}“ (${a.rolle}) gelöscht von „${ich.name}“`);
    return ja();
  }
  if (r === 'benutzer/passkey-widerrufen') {
    const pk = a.passkeys.find((x) => x.id === b.passkeyId);
    if (!pk) return nein(404, 'Diesen Passkey gibt es nicht (mehr).');
    if (a === ich && !a.pwHash && a.passkeys.length === 1) return nein(400, 'Das ist deine einzige Anmeldung – lege vorher ein Passwort oder einen weiteren Passkey an.');
    a.passkeys = a.passkeys.filter((x) => x !== pk);
    // Widerruf (verlorenes Gerät): alle Sitzungen des Benutzers enden — beim eigenen Passkey nur die damit geöffneten, die eigene bleibt
    const n = a === ich ? adminSitzungenBeenden(a.id, info.sitzung || null, pk.id) : adminSitzungenBeenden(a.id);
    await saveAdmins();
    console.log(`🔐 Admin-Benutzer „${a.name}“: Passkey „${pk.name}“ widerrufen von „${ich.name}“${n ? ` (${n} Sitzung${n === 1 ? '' : 'en'} beendet)` : ''}`);
    return ja({ benutzer: adminOeffentlich(a), beendet: n });
  }
  return false;
}

// Admin-Seite: /admin liefert public/admin.html wie eine statische Datei (Login clientseitig, API mit x-admin-key)

// ---------------------------------------------------------------------------
// Jede Anfrage läuft in einem eigenen Kontext (anfrageKontext): darin steht nach der Anmeldung der Admin-Benutzer für die Historie
const server = http.createServer((req, res) => anfrageKontext.run({}, () => anfrageBearbeiten(req, res)));
async function anfrageBearbeiten(req, res) {
  schutzKopfzeilen(res);
  ANTWORTEN.set(req, res);
  // URL-Parsen/Dekodieren geschützt: kaputte Prozentkodierung oder ein ungültiger Host-Header dürfen den
  // Prozess nicht beenden (400 statt unbehandelter Ausnahme). Der Host wird nirgends ausgewertet → feste Basis.
  let url, p;
  try {
    url = new URL(req.url, 'http://localhost');
    p = decodeURIComponent(url.pathname);
  } catch {
    return send(res, 400, { ok: false, error: 'Ungültige URL' });
  }
  // API-Antworten (Konto, Bestellungen, Admin) nie zwischenspeichern — Routen mit eigenem Cache-Control (Vorschaubilder) überschreiben es
  if (p.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');

  try {
    // --- Wartungsmodus: ohne Freigabe nur die Wartungsseite
    if (await wartungTor(req, res, p, url)) return;
    // --- Admin-Anmeldung (Kopf x-admin-key: Sitzung „s.<Token>“ oder Passwort des Haupt-Inhabers) einmal je Anfrage prüfen;
    //     zu viele Fehlversuche → 429 auf Admin-Wegen
    const anmeldung = await adminAnmeldung(req);
    if ((anmeldung === 'gebremst' || anmeldung === 'ueberlast') && (p.startsWith('/api/admin/') || p.startsWith('/admin/'))) {
      // Überlast ist kein Fehlversuch: 503 mit eigener Meldung (die Admin-Oberfläche meldet sich bei 429 ab)
      if (anmeldung === 'ueberlast') { res.setHeader('Retry-After', '60'); return send(res, 503, UEBERLAST); }
      res.setHeader('Retry-After', '900');
      return send(res, 429, { ok: false, error: 'Zu viele falsche Admin-Passwörter – bitte in 15 Minuten noch einmal versuchen.' });
    }
    const kontext = anfrageKontext.getStore();
    if (kontext) kontext.admin = adminVon(req);
    // Rollen: was nur der Inhaber darf (Benutzer, Export kompletter Kundendaten) — 403 für die Rolle „admin“; Feldregeln der
    // Einstellungen (Zugangsdaten) prüft /api/admin/settings selbst
    if (isAdmin(req) && !isInhaber(req) && NUR_INHABER.some((r) => r.test(p))) return send(res, 403, NUR_INHABER_FEHLER);
    // Admin-Benutzer: Anmeldung (Passwort, Passkey), Einladung, Mein Zugang, Benutzerverwaltung
    if (p.startsWith('/api/admin/') && await adminZugangRoute(req, res, p)) return;

    // --- öffentliche API
    if (p === '/api/pricing') {
      const pr = settings.pricing;
      const laufende = aktiveAktionen();
      return send(res, 200, {
        currency: pr.currency,
        products: {
          eierbecher: { single: pr.eierbecher.single, untersetzer: pr.eierbecher.untersetzer, discounts: pr.eierbecher.discounts },
          vase: { single: pr.vase.single, discounts: pr.vase.discounts },
          lampe: { ...pr.lampe, discounts: [] },
        },
        shipping: pr.shipping,
        gravur: pr.gravur,
        muster: pr.muster || {},
        farbschrift: pr.farbschrift || 0,
        volumen: pr.volumen,
        normalHeight: NORMAL_HEIGHT,
        // Produktschalter: der Shop blendet Eierbecher-Elemente aus und nimmt keine Eierbecher-Designs/-Warenkorbzeilen an, solange false
        produkte: { vase: true, eierbecher: produktAktiv('eierbecher'), lampe: produktAktiv('lampe') },
        paypal: { enabled: settings.paypal.enabled && !!settings.paypal.clientId, clientId: settings.paypal.clientId, sandbox: settings.paypal.sandbox },
        // laufende Aktionen (nach Prozent absteigend; leer = keine), aktion = primäre (Kompatibilität)
        // + Serverzeit für den Countdown im Shop (Client rechnet den Zeitversatz heraus)
        aktionen: laufende.map(publicAktion),
        aktion: publicAktion(laufende[0] || null),
        serverNow: new Date().toISOString(),
        // § 11 PAngV: Preis-Historie für die 30-Tage-Fenster der laufenden Aktionen (leer ohne Aktion) — pricing.js referenzpreis()
        // rechnet daraus den niedrigsten Preis der letzten 30 Tage vor Aktionsbeginn (Streichpreis) und die Prozentangabe
        preisHistorie: preisHistorieFuer(laufende),
        // Shop-Angaben (Lieferzeit/Liefergebiet) für Kasse, Produktseiten und Hinweise
        // fristBeginn: Satz je Zahlungsart wie in Bestätigung, Rechnung und AGB § 7 (lib/lieferfrist.js) — Hinweis nach dem Bestellen;
        // kleinunternehmer: Hinweis „keine USt. nach § 19 UStG“ am Preis (§ 6 Abs. 1 PAngV, pricing.js ustText)
        shop: { lieferzeit: settings.shop.lieferzeit, liefergebiet: settings.shop.liefergebiet, fristBeginn: { vorkasse: fristBeginnKurz('vorkasse'), paypal: fristBeginnKurz('paypal') }, kleinunternehmer: !!settings.company?.kleinunternehmer },
        // Kontaktadresse für Anfragen und individuelle Angebote (Hinweis im Konfigurator, FAQ, Fußzeile, Anfrageformular): Antwortadresse
        // der Shop-Mails, sonst die Firmen-E-Mail — von dort kommt die Antwort auf eine Anfrage
        kontakt: { email: anfrageAntwortAdresse() },
        // Hersteller = Anbieter (dieselben Angaben wie im Impressum) — Herstellerangabe beim Produktangebot (GPSR Art. 19)
        anbieter: (({ name, owner, street, zip, city, country, email }) => ({ name: name || BRAND, owner, street, zip, city, country, email }))(settings.company || {}),
        // Druckdatei-Download im Konfigurator (Admin → System; false = keine Download-Knöpfe) und Empfehlungsprogramm an/aus
        stlDownload: settings.shop?.stlDownload !== false, empfehlung: empfehlungAktiv(),
        // Sätze für den Abschnitt „Mit formsam Geld verdienen“ der Startseite (nur bei laufendem Programm): Galerie-Entwürfe und Link
        empfehlungSaetze: empfehlungAktiv() ? { galerie: settings.empfehlung.prozentGalerie, link: settings.empfehlung.prozent, linkFuerAlle: settings.empfehlung.linkFuerAlle === true } : null,
        // Sets mit Preisregel (Admin → Startseite → Sets; nur solange alle Entwürfe freigegeben sind) — der Warenkorb rechnet damit den
        // Set-Rabatt wie computeTotals (pricing.js setRabatte); setEntwuerfe = Vergleichsschlüssel (galerieSig) je Entwurf: nur eine
        // unveränderte Position (gleiche Konfiguration samt Farbe) zählt
        ...(() => {
          const ps = setsFuerPreise();
          const sig = {};
          for (const id of new Set(ps.flatMap((x) => x.eintraege))) { const e = galerie.find((x) => x.id === id); if (e && designs[e.code]) sig[id] = galerieSig(designs[e.code].config); }
          return { sets: ps, setEntwuerfe: sig };
        })(),
      });
    }
    // Desktop-Startseite (ab 701 px, js/startseite-daten.js): nur gepflegte, echte Inhalte — fehlt etwas, fehlt der Teil (die Seite blendet ihn aus)
    if (p === '/api/startseite') {
      if (req.method !== 'GET' && req.method !== 'HEAD') return methodeFalsch(res, 'GET, HEAD');
      return send(res, 200, startseiteOeffentlich());
    }
    // --- Kundenkonten
    if (req.method === 'POST' && p === '/api/auth/register') {
      const { name: rohName, email, password } = await readJson(req, 16 * 1024);
      // Name 2–80 Zeichen ohne < >, E-Mail wie beim Versand (isEmail, ≤ 254) — sonst entstünde ein Konto, an das nie eine Mail geht
      const { name, error: nameFehler } = kontoName(rohName);
      if (nameFehler) return send(res, 400, { ok: false, error: nameFehler });
      const mail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      if (!isEmail(mail)) return send(res, 400, { ok: false, error: 'Bitte gib eine gültige E-Mail-Adresse an.' });
      if (emailLokalFehler(mail)) return send(res, 400, { ok: false, error: emailLokalFehler(mail) });
      const pwFehler = pwRegel(password);
      if (pwFehler) return send(res, 400, { ok: false, error: pwFehler });
      // Bremsen vor der Kontoanlage (jedes neue Konto verschickt eine Mail an die angegebene Adresse): je IP 5 Versuche je Stunde
      // (zählt auch „existiert schon“ → Konten lassen sich nicht massenhaft abfragen), je Empfänger 3 Konten am Tag. Die Grenze
      // insgesamt (30 je Stunde) deckelt nur die Willkommensmails: Darüber entsteht das Konto trotzdem, ohne Mail — den
      // Bestätigungslink fordert man im Konto an („Link erneut senden“). Sonst sperrten wenige Adressen die Registrierung für alle.
      if (forgotLimited(`register-ip:${clientIp(req)}`, REG_IP_MAX, STUNDE_MS)) return send(res, 429, GEBREMST());
      if (users.some((u) => u.email === mail)) return send(res, 400, { ok: false, error: 'Für diese E-Mail existiert schon ein Konto – bitte anmelden' });
      if (rateLimitReached(`register-mail:${mail}`, REG_MAIL_MAX, TAG_MS)) {
        console.warn('⚠️  Registrierung gebremst (Empfänger-Grenze)');
        return send(res, 429, { ok: false, error: 'Für diese E-Mail-Adresse können wir gerade kein Konto anlegen – bitte versuch es morgen noch einmal.' });
      }
      forgotLimited(`register-mail:${mail}`, REG_MAIL_MAX, TAG_MS);
      const ohneMail = forgotLimited('register-alle', REG_ALLE_MAX, STUNDE_MS);
      if (ohneMail && !forgotLimited('register-alle-warn', 1, STUNDE_MS)) console.warn(`⚠️  Registrierung: ${REG_ALLE_MAX} Konten in der letzten Stunde – neue Konten entstehen ohne Willkommensmail (Bestätigungslink im Konto anfordern)`);
      const salt = crypto.randomBytes(16).toString('hex');
      const user = { id: crypto.randomUUID(), name, email: mail, salt, hash: await hashPw(password, salt), address: null, createdAt: new Date().toISOString(), emailVerifiedAt: null };
      if (users.some((u) => u.email === mail)) return send(res, 400, { ok: false, error: 'Für diese E-Mail existiert schon ein Konto – bitte anmelden' });   // parallel angelegt
      const verifyToken = ohneMail ? null : newVerifyToken(user);   // Bestätigungslink kommt mit der Willkommensmail
      users.push(user);
      await saveUsers();
      send(res, 200, { ok: true, token: createSession(user.id), user: publicUser(user), ...(ohneMail ? { ohneMail: true } : {}) });
      if (ohneMail) return;
      return runHook('userRegistered', { id: user.id, name: kontoMailName(user.name), email: user.email, createdAt: user.createdAt, verifyLink: verifyLinkFor(verifyToken) });
    }
    // Anmeldung: Fehlversuche je IP + Konto (10) und je IP (30) in 15 Minuten → 429; das Konto selbst wird nie gesperrt. Jeder Versuch
    // belegt seinen Platz vor der Prüfung (anmeldePlatz) — auch parallel abgeschickte zählen; ein richtiges Passwort gibt ihn frei
    if (req.method === 'POST' && p === '/api/auth/login') {
      const { email, password } = await readJson(req, 16 * 1024);
      const mail = String(email || '').trim().toLowerCase().slice(0, 254);
      const ip = clientIp(req);
      // Auch gelungene Anmeldungen kosten eine scrypt-Rechnung — je Anschluss höchstens LOGIN_OK_IP in 15 Minuten
      if (rateLimitReached(`login-ok:${ip}`, LOGIN_OK_IP)) return send(res, 429, LOGIN_VIELE);
      const platz = anmeldePlatz(ip, mail);
      if (!platz) return send(res, 429, LOGIN_GEBREMST);
      const pp = await pruefPlatz(ip);
      if (!pp) { platz.frei(); return send(res, 503, UEBERLAST); }
      if (rateLimitReached(`login-ok:${ip}`, LOGIN_OK_IP)) { pp(); platz.frei(); return send(res, 429, LOGIN_VIELE); }   // nach dem Warten
      const u = users.find((x) => x.email === mail);
      let stimmt;
      try { stimmt = await passwortStimmt(u, password); } catch (err) {
        platz.frei();
        if (err?.code === 'ueberlast') return send(res, 503, UEBERLAST);
        throw err;
      } finally { pp(); }
      if (!stimmt) return send(res, 401, { ok: false, error: 'E-Mail oder Passwort falsch' });
      platz.frei();
      forgotLimited(`login-ok:${ip}`, LOGIN_OK_IP);
      return send(res, 200, { ok: true, token: createSession(u.id), user: publicUser(u) });
    }
    if (req.method === 'POST' && p === '/api/auth/logout') {
      delete sessions[req.headers['x-auth'] || ''];
      await saveSessions();
      return send(res, 200, { ok: true });
    }
    // Passwort vergessen: Link per Mail (Antwort verrät nicht, ob ein Konto existiert)
    if (req.method === 'POST' && p === '/api/auth/forgot') {
      let body; try { body = jsonAusAnfrage(await readBody(req, 16 * 1024)); } catch { body = {}; }
      const mail = String(body?.email || '').trim().toLowerCase();
      if (mail.length > 254 || !isEmail(mail)) return send(res, 400, { ok: false, error: 'Bitte eine gültige E-Mail-Adresse angeben' });   // 254 = RFC-5321-Maximum
      // IP-Limit zuerst und kurzschließend: eine gesperrte IP legt keine neuen Mail-Schlüssel mehr an. Gebremst: trotzdem 200, aber
      // keine neue Mail und kein neuer Link — die zuletzt verschickten Links bleiben gültig (Dritte können den Inhaber nicht aussperren)
      const gebremst = forgotLimited(`ip:${clientIp(req)}`, FORGOT_IP_MAX) || forgotLimited(`mail:${mail}`);
      send(res, 200, { ok: true });
      const u = users.find((x) => x.email === mail);
      if (!u || gebremst) return;
      try {
        const token = crypto.randomBytes(24).toString('base64url');
        const frueher = [].concat(u.reset || []).filter((r) => r && Number(r.exp) > Date.now()).slice(-(RESET_LINKS - 1));
        u.reset = [...frueher, { hash: sha256(token), exp: Date.now() + RESET_TTL }];
        await saveUsers();
        const m = passwordReset({ user: { name: kontoMailName(u.name), email: u.email }, link: `${baseUrlFor(settings)}/?reset=${token}`, settings });
        await mailer.queue({ to: { name: kontoMailName(u.name), email: u.email }, subject: m.subject, text: m.text, html: m.html, kind: 'passwort-reset', ref: u.id });
      } catch (err) { console.error('Passwort-Reset-Mail fehlgeschlagen:', err?.message || err); }
      return;
    }
    // Neues Passwort mit Token aus der Mail; meldet alle bisherigen Sitzungen ab und startet eine neue
    if (req.method === 'POST' && p === '/api/auth/reset') {
      let body; try { body = jsonAusAnfrage(await readBody(req, 16 * 1024)); } catch { body = {}; }
      const u = userByResetToken(body?.token);
      if (!u) return send(res, 400, { ok: false, error: 'Link ungültig oder abgelaufen' });
      const pwFehler = pwRegel(body?.password);
      if (pwFehler) return send(res, 400, { ok: false, error: pwFehler });
      const salt = crypto.randomBytes(16).toString('hex'), hash = await hashPw(body.password, salt);
      if (userByResetToken(body?.token) !== u) return send(res, 400, { ok: false, error: 'Link ungültig oder abgelaufen' });   // inzwischen benutzt
      u.salt = salt;
      u.hash = hash;
      delete u.reset;   // alle Links aus „Passwort vergessen“ sind damit verbraucht
      // Der Reset-Link kam per Mail an diese Adresse → sie gehört der Person, die jetzt das Passwort setzt
      if (!u.emailVerifiedAt) u.emailVerifiedAt = new Date().toISOString();
      delete u.verify;
      sitzungenBeenden(u.id);
      await saveUsers();
      return send(res, 200, { ok: true, token: createSession(u.id), user: publicUser(u) });
    }
    // E-Mail bestätigen: Token aus dem Link + Anmeldung in genau diesem Konto (siehe newVerifyToken)
    if (req.method === 'POST' && p === '/api/auth/verify') {
      let body; try { body = jsonAusAnfrage(await readBody(req, 16 * 1024)); } catch { body = {}; }
      const me = userFromReq(req);
      if (!me) return send(res, 401, { ok: false, error: 'Bitte melde dich an – dann bestätigen wir deine E-Mail-Adresse.' });
      if (me.emailVerifiedAt) return send(res, 200, { ok: true, user: publicUser(me), schon: true });
      const u = userByToken(body?.token, 'verify');
      if (!u || u.id !== me.id) return send(res, 400, { ok: false, error: 'Der Bestätigungslink ist ungültig, abgelaufen oder gehört zu einem anderen Konto – im Konto kannst du einen neuen anfordern.' });
      u.emailVerifiedAt = new Date().toISOString();
      delete u.verify;
      await saveUsers();
      console.log(`✉️  E-Mail-Adresse bestätigt (Konto ${u.id})`);
      return send(res, 200, { ok: true, user: publicUser(u) });
    }
    // Bestätigungslink erneut senden (angemeldet; je IP und Adresse begrenzt wie „Passwort vergessen“)
    if (req.method === 'POST' && p === '/api/auth/verify-resend') {
      const u = userFromReq(req);
      if (!u) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      if (u.emailVerifiedAt) return send(res, 200, { ok: true, schon: true });
      if (forgotLimited(`verify-ip:${clientIp(req)}`, FORGOT_IP_MAX) || forgotLimited(`verify-mail:${u.email}`)) {
        return send(res, 429, { ok: false, error: 'Zu viele Anfragen – bitte in 15 Minuten noch einmal versuchen.' });
      }
      // Gesamtgrenze je Stunde (wie die Willkommensmails der Registrierung): Sonst wüchse die Mailmenge mit der Zahl der Konten,
      // die jemand über viele Adressen anlegt (je Konto 3 Links je 15 Minuten)
      if (forgotLimited('verify-alle', VERIFY_ALLE_MAX, STUNDE_MS)) {
        if (!forgotLimited('verify-alle-warn', 1, STUNDE_MS)) console.warn(`⚠️  Bestätigungslinks: ${VERIFY_ALLE_MAX} in der letzten Stunde – weitere erst später`);
        return send(res, 429, { ok: false, error: 'Gerade können wir keinen Bestätigungslink senden – bitte versuch es später noch einmal.' });
      }
      const token = newVerifyToken(u);
      await saveUsers();
      send(res, 200, { ok: true });
      try {
        const m = emailBestaetigung({ user: { name: kontoMailName(u.name), email: u.email }, link: verifyLinkFor(token), settings, baseUrl: baseUrlFor(settings) });
        await mailer.queue({ to: { name: kontoMailName(u.name), email: u.email }, subject: m.subject, text: m.text, html: m.html, kind: 'email-bestaetigung', ref: u.id });
      } catch (err) { console.error('Bestätigungsmail fehlgeschlagen:', err?.message || err); }
      return;
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && p === '/api/auth/me') {
      const u = userFromReq(req);
      if (!u) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      // Zuordnung: Bestellungen dieses Kontos (userId) immer; Bestellungen mit derselben E-Mail-Adresse (Gast, Altbestand)
      // erst, wenn die Adresse bestätigt ist — sonst sähe, wer sich mit einer fremden Adresse registriert, deren Bestellungen
      const verified = !!u.emailVerifiedAt;
      const orders = (await listOrders())
        .filter((o) => o.userId === u.id || (verified && (o.customer?.email || '').toLowerCase() === u.email))
        .map((o) => {
          // Beleg-Links und Guthaben-Code nur für Bestellungen dieses Kontos (und Altbestand ohne Schlüssel — der erscheint nur
          // bei bestätigter Adresse): über die Adresse zugeordnete Gastbestellungen zeigen Belegnummern, Link und Code stehen in
          // meinen Mails an die Kundschaft (Bestellbestätigung, Reklamation)
          const links = o.userId === u.id || !o.accessKey;
          const r = o.reklamation;
          return {
            orderId: o.orderId, createdAt: o.createdAt, status: o.status || 'neu',
            total: o.total, invoiceNo: o.invoiceNo, trackingNo: o.trackingNo || '', carrier: o.carrier || '',
            invoiceUrl: o.invoiceNo && links ? orderFileUrl(o, 'rechnung.html') : null,
            invoicePdfUrl: o.invoiceNo && links ? orderFileUrl(o, 'rechnung.pdf') : null,
            // Stornobeleg (Rechnung aufgehoben) — Nummer immer, Link wie bei der Rechnung
            stornoNo: o.storno?.nr || '', stornoUrl: o.storno?.nr && links ? orderFileUrl(o, 'storno.html') : null,
            stornoPdfUrl: o.storno?.nr && links ? orderFileUrl(o, 'storno.pdf') : null,
            paidAt: o.paidAt || null, shippedAt: o.shippedAt || null,
            pieces: (o.lines || []).reduce((s, l) => s + (l.qty || 0), 0),
            // eingegangene Widerrufe (Widerrufsfunktion, E-Mail passte) — nur Referenz und Zeitpunkt
            widerrufe: (Array.isArray(o.widerrufe) ? o.widerrufe : []).filter((w) => w && w.ref).map((w) => ({ ref: String(w.ref), at: w.at || null })),
            reklamation: r ? {   // ohne IBAN/Grund/Notiz
              ...publicRekla(r), gutscheinCode: links ? (r.gutscheinCode || '') : '', gutscheinPerMail: !links && !!r.gutscheinCode,
              gutschriftUrl: r.gutschriftNo && links ? orderFileUrl(o, 'gutschrift.html') : null,
              gutschriftPdfUrl: r.gutschriftNo && links ? orderFileUrl(o, 'gutschrift.pdf') : null,
            } : null,
            // Zeitleiste fürs Konto — nur echte Statuswechsel mit Zeitpunkt; interne Notizen (Admin/Automatik/Mail) bleiben hier
            history: (o.history || []).filter((h) => h && h.by !== 'mail')
              .filter((h, i, a) => i === 0 || h.status !== a[i - 1].status)
              .slice(-30).map((h) => ({ at: h.at, status: h.status })),
          };
        });
      return send(res, 200, { ok: true, user: publicUser(u), orders });
    }
    if (req.method === 'POST' && p === '/api/auth/address') {
      const u = userFromReq(req);
      if (!u) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      const { address, error } = kontoAdresse(await readJson(req, 16 * 1024));   // nur Text: Straße ≤ 120, PLZ ≤ 10, Ort ≤ 80
      if (error) return send(res, 400, { ok: false, error });
      // wie die Kasse (sie übernimmt die Adresse): alle drei Felder oder keines (Adresse entfernen), PLZ nach dem Liefergebiet
      const { street, zip, city } = address;
      if ((street || zip || city) && !(street && zip && city)) {
        return send(res, 400, { ok: false, feld: !street ? 'street' : !zip ? 'zip' : 'city', error: 'Bitte Straße, PLZ und Ort vollständig angeben – oder alle drei Felder leeren, um die Adresse zu entfernen.' });
      }
      if (zip && plzFehler(zip)) return send(res, 400, { ok: false, feld: 'zip', error: plzFehler(zip) });
      u.address = address;
      await saveUsers();
      return send(res, 200, { ok: true });
    }
    // Konto (angemeldet): Passwort ändern (altes Passwort; beendet alle anderen Anmeldungen, Mail „Passwort geändert“),
    // auf allen Geräten abmelden, Konto löschen (Passwort zur Bestätigung). Falsche Passwörter zählen wie bei der Anmeldung.
    if (req.method === 'POST' && (p === '/api/auth/password' || p === '/api/auth/delete' || p === '/api/auth/logout-all')) {
      const u = userFromReq(req);
      if (!u) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      const token = String(req.headers['x-auth'] || '');
      if (p === '/api/auth/logout-all') {
        const n = sitzungenBeenden(u.id);
        await saveSessions();
        return send(res, 200, { ok: true, beendet: n });
      }
      const body = await readJson(req, 16 * 1024);
      // Passwortwechsel je Konto höchstens PW_WECHSEL_MAX je Stunde (jeder verschickt eine Mail, siehe unten) — gezählt werden nur
      // gelungene Wechsel (unten); Tippfehler beim alten Passwort bremst anmeldePlatz, ein zu kurzes neues kostet nichts
      if (p === '/api/auth/password') {
        if (rateLimitReached(`pw-wechsel:${u.id}`, PW_WECHSEL_MAX, STUNDE_MS)) {
          return send(res, 429, { ok: false, error: 'Du hast dein Passwort gerade mehrmals geändert – bitte versuch es in einer Stunde noch einmal.' });
        }
        const pwFehler = pwRegel(body.neuesPasswort);
        if (pwFehler) return send(res, 400, { ok: false, error: pwFehler });
      }
      const platz = anmeldePlatz(clientIp(req), u.email);
      if (!platz) return send(res, 429, LOGIN_GEBREMST);
      const pp = await pruefPlatz(clientIp(req));
      if (!pp) { platz.frei(); return send(res, 503, UEBERLAST); }
      const altes = p === '/api/auth/password' ? body?.altesPasswort : body?.passwort;
      let stimmt;
      try { stimmt = await passwortStimmt(u, altes); } catch (err) {
        platz.frei();
        if (err?.code === 'ueberlast') return send(res, 503, UEBERLAST);
        throw err;
      } finally { pp(); }
      if (!stimmt) return send(res, 400, { ok: false, error: p === '/api/auth/password' ? 'Das bisherige Passwort stimmt nicht.' : 'Das Passwort stimmt nicht.' });
      platz.frei();
      if (p === '/api/auth/delete') {
        await kontoLoeschen(u, 'auf Wunsch im Konto');
        return send(res, 200, { ok: true });
      }
      if (!users.includes(u)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });   // inzwischen gelöscht
      if (forgotLimited(`pw-wechsel:${u.id}`, PW_WECHSEL_MAX, STUNDE_MS)) {   // gleichzeitig abgeschickte Wechsel: Grenze gilt trotzdem
        return send(res, 429, { ok: false, error: 'Du hast dein Passwort gerade mehrmals geändert – bitte versuch es in einer Stunde noch einmal.' });
      }
      u.salt = crypto.randomBytes(16).toString('hex');
      u.hash = await hashPw(body.neuesPasswort, u.salt);
      delete u.reset;
      const beendet = sitzungenBeenden(u.id, token);
      await saveUsers();
      await saveSessions();
      send(res, 200, { ok: true, beendet });
      // Hinweis-Mail an die Kontoadresse: je Adresse und Tag höchstens 3, solange sie nicht bestätigt ist nur 1 — wer ein Konto mit
      // fremder Adresse anlegt, kann darüber keine Mail-Flut an Dritte auslösen
      if (forgotLimited(`pw-mail:${u.email}`, u.emailVerifiedAt ? 3 : 1, TAG_MS)) return console.log(`🔐 Passwort von Konto ${u.id} geändert – Hinweis-Mail heute schon verschickt, keine weitere`);
      try {
        const name = kontoMailName(u.name);
        const m = passwortGeaendert({ user: { name, email: u.email }, settings, baseUrl: baseUrlFor(settings) });
        await mailer.queue({ to: { name, email: u.email }, subject: m.subject, text: m.text, html: m.html, kind: 'passwort-geaendert', ref: u.id });
      } catch (err) { console.error('Mail „Passwort geändert“ fehlgeschlagen:', err?.message || err); }
      return;
    }

    // --- Empfehlungsprogramm „Empfehlen & verdienen“ (Abschnitt „Empfehlungsprogramm“ oben, lib/empfehlung.js)
    // Öffentlich: Code-Prüfung für ?ref — liefert NUR gültig + Anzeigename (erst nach der Zustimmung der Person, sonst ''), Rabatt für
    // Bestellende und ob er mit Aktionen gilt (eigener Code des angemeldeten Kontos: ungültig, eigener). Gültig nur Codes mit
    // persönlichem Link (freigeschaltet oder „Link für alle“).
    // Ungültige zählen in der Bremse gegen Code-Raten (EMPF_FEHL_*, dann 429).
    const mEmpfCode = p.match(/^\/api\/empfehlung\/([A-Za-z0-9-]{1,40})$/);
    if (req.method === 'GET' && mEmpfCode) {
      const ip = clientIp(req);
      if (forgotLimited(`empf-pruef:${ip}`, EMPF_PRUEF_IP_MAX, STUNDE_MS) || empfFehlGebremst(ip)) return send(res, 429, GEBREMST());
      const u = empfehlungAktiv() ? teilnehmerMitCode(mEmpfCode[1]) : null;
      const e = u ? empfehlerVon(u.id, { link: true }) : null;
      if (!e) { empfFehlZaehlen(ip); return send(res, 200, { ok: true, gueltig: false }); }
      if (userFromReq(req)?.id === u.id) return send(res, 200, { ok: true, gueltig: false, eigener: true });
      return send(res, 200, { ok: true, gueltig: true, code: e.code, alias: e.alias, rabatt: e.rabatt, mitAktion: e.mitAktion });
    }
    // Konto: Abschnitt lesen, Teilnahme starten/beenden, den Bedingungen zustimmen, Auszahlung anfordern
    if (p === '/api/auth/empfehlung' || p.startsWith('/api/auth/empfehlung/')) {
      const u = userFromReq(req);
      if (!u) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      if ((req.method === 'GET' || req.method === 'HEAD') && p === '/api/auth/empfehlung') return send(res, 200, await kontoEmpfehlung(u));
      const aktion = { '/api/auth/empfehlung/start': 'start', '/api/auth/empfehlung/ende': 'ende', '/api/auth/empfehlung/zustimmen': 'zustimmen', '/api/auth/empfehlung/auszahlung': 'auszahlung' }[p];
      if (req.method === 'POST' && aktion) {
        const body = await readJson(req, 16 * 1024);
        // Pausiert: keine neue Teilnahme — beenden, zustimmen und verdiente Provisionen auszahlen lassen geht weiter (/mitmachen § 5)
        if (!empfehlungAktiv() && aktion === 'start') return send(res, 409, { ok: false, code: 'aus', error: 'Das Empfehlungsprogramm ist gerade pausiert.' });
        const e = teilnahmeVon(u);
        if (e?.gesperrt && aktion !== 'ende') return send(res, 403, { ok: false, code: 'gesperrt', error: 'Deine Teilnahme am Empfehlungsprogramm ist gesperrt – schreib uns bitte; Provisionen, die nicht auf dem Verstoß beruhen, zahlen wir dir nach Klärung aus.' });
        const ip = clientIp(req), jetzt = new Date().toISOString();
        if (aktion === 'start' || aktion === 'ende' || aktion === 'zustimmen') {
          if (forgotLimited(`empf-konto:${ip}`, EMPF_KONTO_IP_MAX, STUNDE_MS)) return send(res, 429, GEBREMST());
          if (aktion === 'ende') {
            // „Teilnahme beenden“ beendet alles — auch eine Freischaltung (Link und Code gelten sofort nicht mehr)
            if (e?.aktiv) {
              e.aktiv = false; e.beendetAt = jetzt;
              if (e.partner) { e.partner = null; e.partnerBeendet = { at: jetzt, von: 'selbst' }; }
              await saveUsers();
              console.log(`🤝 Empfehlungsprogramm: Konto ${u.id} hat die Teilnahme beendet (Code ${e.code} ungültig)`);
            }
            return send(res, 200, await kontoEmpfehlung(u));
          }
          if (aktion === 'zustimmen') {
            // Zustimmung zu den Teilnahmebedingungen (Häkchen „gelesen, mindestens 18“) — nötig vor der ersten Auszahlung, etwa nach einer
            // Freischaltung durch den Inhaber; auch nach dem Ende der Teilnahme (verdiente Provisionen bleiben auszahlbar)
            if (!e) return send(res, 409, { ok: false, error: 'Du nimmst nicht am Empfehlungsprogramm teil.' });
            if (body.bedingungen !== true) return send(res, 400, { ok: false, feld: 'bedingungen', error: 'Bitte bestätige, dass du die Teilnahmebedingungen gelesen hast und mindestens 18 Jahre alt bist.' });
            const neuZu = !e.zustimmungAt || e.bedingungenFassung !== empf.BEDINGUNGEN_FASSUNG;
            if (neuZu) {
              e.zustimmungAt = jetzt; e.bedingungenFassung = empf.BEDINGUNGEN_FASSUNG;
              await saveUsers();
              console.log(`🤝 Empfehlungsprogramm: Konto ${u.id} hat den Teilnahmebedingungen zugestimmt (Fassung ${empf.BEDINGUNGEN_FASSUNG})`);
            }
            return send(res, 200, await kontoEmpfehlung(u));
          }
          if (!u.emailVerifiedAt) return send(res, 403, { ok: false, code: 'email', error: 'Bitte bestätige zuerst deine E-Mail-Adresse – den Link findest du in deiner Willkommensmail oder oben über „Link erneut senden“.' });
          if (body.bedingungen !== true) return send(res, 400, { ok: false, feld: 'bedingungen', error: 'Bitte bestätige, dass du die Teilnahmebedingungen gelesen hast und mindestens 18 Jahre alt bist.' });
          const a = empf.aliasAus(body.alias, { marken: [BRAND] });
          if (a.error) return send(res, 400, { ok: false, feld: 'alias', error: a.error });
          if (e?.aktiv) return send(res, 200, await kontoEmpfehlung(u));   // schon dabei (Doppelklick, zweiter Tab)
          // Neue Teilnahme: nur der Galerie-Teil (partner: null ausdrücklich — so wird sie nach einem Neustart nie „Bestand“); persönlicher
          // Link nur nach Freischaltung durch den Inhaber oder mit „Link für alle“. Frühere Codes bleiben gesperrt (alteCodes).
          const alt = { alteCodes: Array.isArray(e?.alteCodes) ? [...e.alteCodes] : [] };
          if (e?.code) alteCodeDazu(alt, e.code);
          u.empfehlung = {
            code: neuerEmpfCode(), aktiv: true, prozent: empf.eigenerSatz(e?.prozent), beigetretenAt: jetzt,
            bedingungenFassung: empf.BEDINGUNGEN_FASSUNG, zustimmungAt: jetzt, alias: a.alias, gesperrt: false, partner: null,
            ...(alt.alteCodes.length ? { alteCodes: alt.alteCodes } : {}),
            ...(e?.partnerBeendet && typeof e.partnerBeendet === 'object' ? { partnerBeendet: e.partnerBeendet } : {}),
          };
          await saveUsers();
          console.log(`🤝 Empfehlungsprogramm: Konto ${u.id} nimmt teil (Code ${u.empfehlung.code})`);
          return send(res, 200, await kontoEmpfehlung(u));
        }
        // Auszahlung anfordern: als Guthaben-Code oder per Überweisung/PayPal (IBAN bzw. Adresse nur in dieser Anforderung)
        if (!e) return send(res, 409, { ok: false, error: 'Du nimmst nicht am Empfehlungsprogramm teil.' });
        // Auszahlen erst nach der Zustimmung zu den Teilnahmebedingungen (Freischaltung durch den Inhaber gilt sofort, die Zustimmung kommt im Konto)
        if (!e.zustimmungAt) return send(res, 409, { ok: false, code: 'zustimmung', error: 'Bitte stimm zuerst oben den Teilnahmebedingungen zu – dann können wir dir etwas auszahlen.' });
        const art = empf.auszahlungsArt(body.art);   // nur eigene Schlüssel — „toString“, „__proto__“ … sind keine Art
        if (!art) return send(res, 400, { ok: false, feld: 'art', error: 'Bitte wähle, wie du dein Geld bekommen möchtest.' });
        const angaben = { art };
        if (art === 'ueberweisung') {
          const iban = typeof body.iban === 'string' ? body.iban.replace(/\s+/g, '').toUpperCase().slice(0, 40) : '';
          if (!empf.ibanGueltig(iban)) return send(res, 400, { ok: false, feld: 'iban', error: 'Bitte prüf die IBAN – die Prüfziffer stimmt nicht.' });
          const k = kontoName(typeof body.kontoinhaber === 'string' ? ohneFormatzeichen(body.kontoinhaber) : '');
          if (k.error) return send(res, 400, { ok: false, feld: 'kontoinhaber', error: 'Bitte gib den Kontoinhaber an (2 bis 80 Zeichen).' });
          angaben.ziel = iban; angaben.kontoinhaber = k.name;
        } else if (art === 'paypal') {
          const mail = typeof body.paypal === 'string' ? body.paypal.trim().toLowerCase().slice(0, 254) : '';
          if (!isEmail(mail)) return send(res, 400, { ok: false, feld: 'paypal', error: 'Bitte gib die E-Mail-Adresse deines PayPal-Kontos an.' });
          angaben.ziel = mail;
        }
        if (rateLimitReached(`empf-auszahlung:${u.id}`, EMPF_AUSZAHLUNG_MAX, TAG_MS) || rateLimitReached(`empf-auszahlung-ip:${ip}`, EMPF_AUSZAHLUNG_IP_MAX, STUNDE_MS)) {
          return send(res, 429, { ok: false, error: 'Du hast heute schon mehrmals eine Auszahlung angefordert – bitte versuch es morgen noch einmal.' });
        }
        forgotLimited(`empf-auszahlung-ip:${ip}`, EMPF_AUSZAHLUNG_IP_MAX, STUNDE_MS);
        forgotLimited(`empf-auszahlung:${u.id}`, EMPF_AUSZAHLUNG_MAX, TAG_MS);
        const r = await auszahlungAnfordern(u, angaben);
        if (r.error) return send(res, r.status || 409, { ok: false, error: r.error });
        send(res, 200, await kontoEmpfehlung(u));
        console.log(`🤝 Empfehlungsprogramm: Auszahlung ${r.auszahlung.id} über ${money(r.auszahlung.betrag)} angefordert (${art})`);
        try {   // Meldung an den Shop (wie Anfragen: Admin-Adresse, sonst Firmen-Adresse)
          const admins = adminEmpfaenger();
          if (admins.length) {
            const m = adminEmpfehlungAuszahlung({ auszahlung: r.auszahlung, teilnehmer: { name: u.name, email: u.email, code: e.code, alias: e.alias }, settings, baseUrl: baseUrlFor(settings) });
            await mailer.queue({ to: admins, subject: m.subject, text: m.text, html: m.html, kind: 'admin-empfehlung', ref: r.auszahlung.id });
          } else console.warn(`✉️  Auszahlung ${r.auszahlung.id}: keine Admin-Adresse eingetragen – steht nur im Admin unter „Empfehlungen“`);
        } catch (err) { console.error(`Auszahlung ${r.auszahlung.id}: Meldung an den Shop fehlgeschlagen:`, err?.message || err); }
        return;
      }
    }
    // Admin: Bereich „Empfehlungen“ (Einstellungen, Teilnehmer, Auszahlungen, CSV)
    if (p === '/api/admin/empfehlung' || p.startsWith('/api/admin/empfehlung/')) {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      // Rollen: Einstellungen, Auszahlungen und CSV nur Inhaber (NUR_INHABER, oben im Request-Handler); Protokollzeilen nennen den Benutzer
      const inhaber = isInhaber(req), wer = adminName(req);
      const uebersicht = () => adminEmpfehlung({ inhaber });
      if (req.method === 'GET' && p === '/api/admin/empfehlung') return send(res, 200, await uebersicht());
      if (req.method === 'GET' && p === '/api/admin/empfehlung/auszahlungen.csv') {
        const konto = (id) => { const u = users.find((x) => x.id === id); return u ? { name: u.name, email: u.email, code: u.empfehlung?.code } : null; };
        const datum = (iso) => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleString('de-DE', { timeZone: TZ }) : '');
        const liste = auszahlungen.slice().sort((a, b) => String(a.at).localeCompare(String(b.at)));
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="formsam-auszahlungen.csv"', 'Cache-Control': 'no-store' });
        return res.end(empf.auszahlungenCsv(liste, { teilnehmer: konto, datum }));
      }
      if (req.method === 'POST' && p === '/api/admin/empfehlung/einstellungen') {
        const body = await readJson(req, 16 * 1024);
        if (body.baseRev !== undefined && body.baseRev !== settings.rev) return send(res, 409, { ok: false, code: 'stand', error: 'Inzwischen geändert – bitte neu laden', rev: settings.rev });
        let neu;
        try { neu = empf.einstellungenAus(body.einstellungen, settings.empfehlung); } catch (err) { return send(res, err.httpCode || 400, { ok: false, error: err.message }); }
        const vorher = settings.empfehlung;
        settings.empfehlung = neu;
        settings.rev = (settings.rev || 0) + 1;
        await saveSettings();
        if (JSON.stringify(vorher) !== JSON.stringify(neu)) {
          console.log(`🤝 Empfehlungsprogramm: Einstellungen von ${wer} gespeichert – ${neu.aktiv ? 'an' : 'aus'}, Link ${neu.prozent} %, Galerie ${neu.prozentGalerie} %, Haltefrist ${neu.halteTage} Tage, Auszahlung ab ${money(neu.mindestAuszahlung)}, Link für alle ${neu.linkFuerAlle ? 'an' : 'aus'}`);
        }
        // „Link für alle“ aus: nicht freigeschaltete Teilnehmende verlieren ihren Link — vorher Bescheid sagen (/mitmachen § 10)
        const betroffen = vorher.linkFuerAlle === true && neu.linkFuerAlle !== true
          ? users.filter((u) => teilnahmeVon(u)?.aktiv === true && !u.empfehlung.partner).length : 0;
        return send(res, 200, { ok: true, einstellungen: settings.empfehlung, rev: settings.rev,
          ...(betroffen ? { hinweis: `${betroffen} Teilnehmende ohne Freischaltung haben jetzt keinen persönlichen Link mehr – sag ihnen per Mail Bescheid (/mitmachen § 10).` } : {}) });
      }
      // Eingaben der Freischaltung (Freischalten, Ändern) → { w } oder { status, body } — Code eindeutig (codeVergeben, eigene alte Codes
      // frei), Anzeigename wie bei der Teilnahme, eigener Satz (leer = Standard), Rabatt 0–50 %, „mit Aktion kombinierbar“, Mail ja/nein
      const partnerEingaben = (body, u) => {
        const w = {};
        const fehler = (status, x) => ({ status, body: { ok: false, ...x } });
        if (body.code !== undefined && body.code !== null && body.code !== '') {
          const c = empf.codeEigenAus(body.code);
          if (c.error) return fehler(400, { feld: 'code', error: c.error });
          const belegt = codeVergeben(c.code, { ausser: u.id });
          if (belegt) return fehler(409, { feld: 'code', code: 'belegt', error: belegt === 'gutschein' ? `Den Code „${c.code}“ gibt es schon als Gutschein – bitte einen anderen wählen.` : `Den Code „${c.code}“ hatte oder hat schon jemand – ein alter Link soll nie zu jemand anderem führen. Bitte einen anderen wählen.` });
          w.code = c.code;
        }
        if (body.alias !== undefined && body.alias !== null && body.alias !== '') {
          const a = empf.aliasAus(body.alias, { marken: [BRAND] });
          if (a.error) return fehler(400, { feld: 'alias', error: a.error });
          w.alias = a.alias;
        }
        if (body.prozent !== undefined) {
          if (body.prozent === null || body.prozent === '') w.prozent = null;
          else { try { w.prozent = empf.prozentAus(body.prozent, 'Provision'); } catch (err) { return fehler(400, { feld: 'prozent', error: err.message }); } }
        }
        if (body.rabatt !== undefined) {
          if (body.rabatt === null || body.rabatt === '') w.rabatt = 0;
          else { try { w.rabatt = empf.rabattAus(body.rabatt); } catch (err) { return fehler(400, { feld: 'rabatt', error: err.message }); } }
        }
        if (body.mitAktion !== undefined) {
          if (typeof body.mitAktion !== 'boolean') return fehler(400, { feld: 'mitAktion', error: 'Mit Aktion kombinierbar: an oder aus (true/false)' });
          w.mitAktion = body.mitAktion;
        }
        if (body.mail !== undefined && typeof body.mail !== 'boolean') return fehler(400, { feld: 'mail', error: 'Mail an die Person senden: an oder aus (true/false)' });
        return { w };
      };
      const teilnehmerAus = (body) => (typeof body.userId === 'string' ? users.find((x) => x.id === body.userId) || null : null);
      const PROGRAMM_AUS_HINWEIS = 'Das Programm ist gerade aus – Link und Code gelten erst, wenn du es einschaltest. Die Mail kannst du dann über „✉️ Mail senden“ verschicken.';
      const satzText = (v) => (v === null || v === undefined ? 'Standard' : `${v} %`);
      // Freischalten (nur Inhaber, NUR_INHABER): persönlicher Link /?ref=CODE und derselbe Code für die Kasse, mit Rabatt für Bestellende —
      // gilt sofort; die Person stimmt den Bedingungen im Konto zu, bevor sie sich etwas auszahlen lässt. Ohne Teilnahme legt die Freischaltung
      // sie an (Zustimmung offen), eine beendete lebt mit neuem Code wieder auf (Zustimmung neu), eine aktive behält ihren Code, wenn keiner
      // angegeben ist. Mail an die Person (Vorgabe an) nur bei laufendem Programm.
      if (req.method === 'POST' && p === '/api/admin/empfehlung/freischalten') {
        const body = await readJson(req, 16 * 1024);
        const u = teilnehmerAus(body);
        if (!u) return send(res, 404, { ok: false, error: 'Kundenkonto unbekannt' });
        if (!u.emailVerifiedAt) return send(res, 409, { ok: false, code: 'email', error: 'Die E-Mail-Adresse dieses Kontos ist noch nicht bestätigt – freischalten können wir erst danach (Bestätigungslink in der Willkommensmail bzw. „Link erneut senden“ im Konto).' });
        let e = teilnahmeVon(u);
        if (e?.gesperrt) return send(res, 409, { ok: false, code: 'gesperrt', error: 'Die Teilnahme ist gesperrt – bitte erst entsperren.' });
        if (e?.aktiv === true && e.partner) return send(res, 409, { ok: false, code: 'schon', error: 'Schon freigeschaltet – Code, Rabatt und Satz änderst du über „Ändern“.' });
        const ein = partnerEingaben(body, u);
        if (ein.status) return send(res, ein.status, ein.body);
        const { w } = ein;
        let alias = w.alias || (e?.alias ? String(e.alias) : '');
        if (!alias) {
          const a = empf.aliasAus(String(u.name || '').trim().split(/\s+/)[0] || '', { marken: [BRAND] });
          if (a.error) return send(res, 400, { ok: false, feld: 'alias', error: 'Bitte einen Anzeigenamen angeben – der Vorname des Kontos geht dafür nicht.' });
          alias = a.alias;
        }
        const jetzt = new Date().toISOString(), von = adminVon(req)?.name || '';
        const vorher = e ? 'aktiv' : 'neu';
        if (!e) {
          e = { code: w.code || neuerEmpfCode(), ...(w.code ? { codeEigen: true } : {}), aktiv: true, prozent: w.prozent ?? null, beigetretenAt: jetzt,
            bedingungenFassung: '', zustimmungAt: null, alias, gesperrt: false, partner: null };
          u.empfehlung = e;
        } else {
          if (e.aktiv !== true) {
            // beendete Teilnahme: ihr Code galt als ungültig → neuer Code; den Bedingungen stimmt sie neu zu
            const neuCode = w.code || neuerEmpfCode();
            if (neuCode !== e.code) alteCodeDazu(e, e.code);
            e.code = neuCode;
            if (w.code) e.codeEigen = true; else delete e.codeEigen;
            e.aktiv = true; e.beigetretenAt = jetzt; delete e.beendetAt; e.zustimmungAt = null; e.bedingungenFassung = '';
          } else if (w.code) {
            if (w.code !== e.code) alteCodeDazu(e, e.code);
            e.code = w.code; e.codeEigen = true;
          }
          if (Array.isArray(e.alteCodes)) { e.alteCodes = e.alteCodes.filter((c) => c !== e.code); if (!e.alteCodes.length) delete e.alteCodes; }
          e.alias = alias;
          if (w.prozent !== undefined) e.prozent = w.prozent;
          if (!Object.hasOwn(e, 'zustimmungAt')) e.zustimmungAt = null;
        }
        const rabatt = w.rabatt ?? 0;
        e.partner = { seit: jetzt, von, rabatt, mitAktion: rabatt > 0 ? w.mitAktion === true : false, mailAt: null };
        delete e.partnerBeendet;   // gilt nur für die letzte beendete Freischaltung (Hinweis im Admin vor einer neuen)
        await saveUsers();
        let mail = null, hinweis = '';
        if (body.mail !== false) {
          if (empfehlungAktiv()) mail = await partnerMailSenden(u);
          else hinweis = PROGRAMM_AUS_HINWEIS;
        } else if (!empfehlungAktiv()) hinweis = PROGRAMM_AUS_HINWEIS;
        console.log(`🤝 Empfehlungsprogramm: Konto ${u.id} von ${wer} freigeschaltet (${vorher === 'neu' ? 'neue Teilnahme, ' : ''}Code ${e.code}, Rabatt ${rabatt} %, Satz ${satzText(empf.eigenerSatz(e.prozent))}, Mail ${mail ? mail.status : 'aus'})`);
        return send(res, 200, { ...(await uebersicht()),
          partner: { userId: u.id, code: e.code, codeAnzeige: empfCodeAnzeige(e), link: empfLink(e.code), rabatt: e.partner.rabatt, mitAktion: e.partner.mitAktion, linkGueltig: empfLinkGilt(u) },
          mail, ...(hinweis ? { hinweis } : {}) });
      }
      // Freischaltung beenden (nur Inhaber): Link und Code gelten sofort nicht mehr — der Code kommt zu den alten (nie neu vergeben), die
      // Teilnahme bekommt eine neue zufällige Kennung (mit „Link für alle“ wirkt nur diese, ohne Rabatt). Galerie-Teil, Provisionen und
      // Auszahlungen bleiben. mail: true → Mail „Dein Empfehlungslink gilt nicht mehr“ an die Person (/mitmachen § 9 „ich sage dir
      // Bescheid“); ging keine hinaus (aus, Versand aus, Fehler), erinnert der Hinweis daran, selbst Bescheid zu sagen.
      if (req.method === 'POST' && p === '/api/admin/empfehlung/freischaltung-ende') {
        const body = await readJson(req, 16 * 1024);
        const u = teilnehmerAus(body);
        if (!teilnahmeVon(u)) return send(res, 404, { ok: false, error: 'Teilnehmer unbekannt' });
        const e = u.empfehlung;
        if (!e.partner) return send(res, 409, { ok: false, code: 'nicht', error: 'Nicht freigeschaltet.' });
        if (body.mail !== undefined && typeof body.mail !== 'boolean') return send(res, 400, { ok: false, feld: 'mail', error: 'Mail an die Person senden: an oder aus (true/false)' });
        const bestand = e.partner.bestand === true, alt = e.code, altAnzeige = empfCodeAnzeige(e), jetzt = new Date().toISOString();
        alteCodeDazu(e, alt);
        e.code = neuerEmpfCode(); delete e.codeEigen;
        e.partner = null; e.partnerBeendet = { at: jetzt, von: adminVon(req)?.name || '' };
        await saveUsers();
        const mail = body.mail === true ? await partnerEndeMailSenden(u, altAnzeige) : null;
        console.log(`🤝 Empfehlungsprogramm: Freischaltung von Konto ${u.id} von ${wer} beendet (Code ${alt} ungültig, Mail ${mail ? mail.status : 'aus'})`);
        const unterwegs = !!mail && mail.status !== 'deaktiviert' && mail.status !== 'fehler';
        const hinweis = unterwegs ? '' : bestand
          ? 'Dieser Link stammte von vor dem 01.12.2026 – sag der Person bitte per Mail Bescheid (/mitmachen § 10).'
          : `Sag der Person bitte selbst Bescheid, dass ihr Link und Code ${altAnzeige} nicht mehr gelten (/mitmachen § 9)${mail ? ` – die Mail ging nicht hinaus (${mail.status === 'deaktiviert' ? 'Versand ist aus' : mail.error || mail.status})` : ''}.`;
        return send(res, 200, { ...(await uebersicht()), mail, ...(hinweis ? { hinweis } : {}) });
      }
      // Mail mit Link, Code und Bedingungen (noch einmal) an eine freigeschaltete Person (nur Inhaber)
      if (req.method === 'POST' && p === '/api/admin/empfehlung/partner-mail') {
        const body = await readJson(req, 16 * 1024);
        const u = teilnehmerAus(body);
        if (!teilnahmeVon(u)) return send(res, 404, { ok: false, error: 'Teilnehmer unbekannt' });
        const e = u.empfehlung;
        if (!e.partner || e.aktiv !== true) return send(res, 409, { ok: false, code: 'nicht', error: 'Nicht freigeschaltet.' });
        if (e.gesperrt) return send(res, 409, { ok: false, code: 'gesperrt', error: 'Die Teilnahme ist gesperrt – Link und Code gelten gerade nicht.' });
        if (!empfehlungAktiv()) return send(res, 409, { ok: false, code: 'aus', error: 'Das Programm ist aus – die Mail kündigte einen Link an, der gerade nicht gilt.' });
        const mail = await partnerMailSenden(u);
        console.log(`🤝 Empfehlungsprogramm: Mail mit Link und Code an Konto ${u.id} von ${wer} (${mail.status})`);
        return send(res, 200, { ok: true, mail });
      }
      if (req.method === 'POST' && p === '/api/admin/empfehlung/teilnehmer') {
        const body = await readJson(req, 16 * 1024);
        const u = teilnehmerAus(body);
        if (!teilnahmeVon(u)) return send(res, 404, { ok: false, error: 'Teilnehmer unbekannt' });
        const e = u.empfehlung;
        // Eigener Satz, Sperre und die Freischaltung (Code, Rabatt, Aktion, Mail) sind Geld → nur der Inhaber; den Anzeigenamen ändern
        // (Moderation) darf auch ein Admin
        const partnerFeld = ['code', 'rabatt', 'mitAktion', 'mail'].some((k) => body[k] !== undefined);
        if ((body.prozent !== undefined || body.gesperrt !== undefined || partnerFeld) && !inhaber) return send(res, 403, NUR_INHABER_FEHLER);
        if (partnerFeld && !e.partner) return send(res, 409, { ok: false, code: 'nicht', error: 'Nicht freigeschaltet – erst „Freischalten …“.' });
        if (body.gesperrt !== undefined && typeof body.gesperrt !== 'boolean') return send(res, 400, { ok: false, error: 'Sperre: an oder aus (true/false)' });
        // Anzeigename ändern (unpassender Name — /mitmachen § 2): dieselbe Prüfung wie bei der Teilnahme
        let alias;
        if (body.alias !== undefined) {
          const a = empf.aliasAus(body.alias, { marken: [BRAND] });
          if (a.error) return send(res, 400, { ok: false, feld: 'alias', error: a.error });
          alias = a.alias;
        }
        let prozent;
        if (body.prozent !== undefined) {
          if (body.prozent === null || body.prozent === '') prozent = null;
          else { try { prozent = empf.prozentAus(body.prozent, 'Eigener Satz'); } catch (err) { return send(res, 400, { ok: false, feld: 'prozent', error: err.message }); } }
        }
        let w = {};
        if (partnerFeld) {
          const ein = partnerEingaben({ code: body.code, rabatt: body.rabatt, mitAktion: body.mitAktion, mail: body.mail }, u);
          if (ein.status) return send(res, ein.status, ein.body);
          w = ein.w;
        }
        if (alias !== undefined && alias !== e.alias) { console.log(`🤝 Empfehlungsprogramm: Anzeigename von Teilnehmer ${u.id} von ${wer} geändert`); e.alias = alias; }
        if (prozent !== undefined && prozent !== empf.eigenerSatz(e.prozent)) console.log(`🤝 Empfehlungsprogramm: eigener Satz von Teilnehmer ${u.id} von ${wer} auf ${satzText(prozent)} gesetzt`);
        if (prozent !== undefined) e.prozent = prozent;
        if (body.gesperrt !== undefined && body.gesperrt !== (e.gesperrt === true)) {
          e.gesperrt = body.gesperrt;
          if (body.gesperrt) e.gesperrtAt = new Date().toISOString(); else delete e.gesperrtAt;
          console.log(`🤝 Empfehlungsprogramm: Teilnehmer ${u.id} von ${wer} ${body.gesperrt ? 'gesperrt' : 'entsperrt'}`);
        }
        let codeNeu = false, alterCodeAnzeige = '';
        if (partnerFeld) {
          const p0 = empf.partnerNorm(e.partner);
          const aenderung = [];
          if (w.code && w.code !== e.code) {
            const alt = e.code;
            alterCodeAnzeige = empfCodeAnzeige(e);
            alteCodeDazu(e, alt);
            e.code = w.code; e.codeEigen = true; codeNeu = true;
            if (Array.isArray(e.alteCodes)) { e.alteCodes = e.alteCodes.filter((c) => c !== e.code); if (!e.alteCodes.length) delete e.alteCodes; }
            aenderung.push(`Code ${alt} → ${e.code}`);
          } else if (w.code) e.codeEigen = true;
          const rabatt = w.rabatt ?? p0.rabatt;
          const mitAktion = rabatt > 0 ? (w.mitAktion ?? p0.mitAktion) : false;
          if (rabatt !== p0.rabatt) aenderung.push(`Rabatt ${p0.rabatt} % → ${rabatt} %`);
          if (mitAktion !== p0.mitAktion) aenderung.push(`mit Aktion ${mitAktion ? 'kombinierbar' : 'nicht kombinierbar'}`);
          e.partner = { ...p0, rabatt, mitAktion, ...(aenderung.length ? { geaendertAt: new Date().toISOString(), geaendertVon: adminVon(req)?.name || '' } : {}) };
          if (aenderung.length) console.log(`🤝 Empfehlungsprogramm: Freischaltung von Teilnehmer ${u.id} von ${wer} geändert (${aenderung.join(', ')})`);
        }
        await saveUsers();
        let mail = null, hinweis = '';
        if (body.mail === true) {
          if (empfehlungAktiv() && e.aktiv === true && !e.gesperrt) mail = await partnerMailSenden(u, { geaendert: true, alterCode: alterCodeAnzeige });
          else hinweis = empfehlungAktiv() ? 'Keine Mail verschickt – die Teilnahme ist beendet oder gesperrt.' : PROGRAMM_AUS_HINWEIS;
        }
        // neuer Code ohne Mail, die hinausging: der alte gilt schon nicht mehr — selbst Bescheid sagen (/mitmachen § 9)
        if (codeNeu && !(mail && mail.status !== 'deaktiviert' && mail.status !== 'fehler')) {
          hinweis = `${hinweis ? `${hinweis} ` : ''}Der bisherige Code ${alterCodeAnzeige} gilt nicht mehr – gib der Person den neuen selbst weiter (/mitmachen § 9).`;
        }
        return send(res, 200, { ...(await uebersicht()), ...(mail ? { mail } : {}), ...(hinweis ? { hinweis } : {}), ...(codeNeu ? { partner: { userId: u.id, code: e.code, codeAnzeige: empfCodeAnzeige(e), link: empfLink(e.code), rabatt: e.partner.rabatt, mitAktion: e.partner.mitAktion, linkGueltig: empfLinkGilt(u) } } : {}) });
      }
      if (req.method === 'POST' && p === '/api/admin/empfehlung/anlegen') {
        const body = await readJson(req, 16 * 1024);
        const userId = typeof body.userId === 'string' ? body.userId.slice(0, 100) : '';
        const u = users.find((x) => x.id === userId) || null;
        // bekannt: Teilnehmer mit Konto oder Konto-ID aus Provisionen/Auszahlungen (gelöschtes Konto)
        const bekannt = (u && u.empfehlung) || auszahlungen.some((a) => a.userId === userId)
          || (userId && (await listOrders()).some((o) => Array.isArray(o.provisionen) && o.provisionen.some((x) => x?.userId === userId)));
        if (!userId || !bekannt) return send(res, 404, { ok: false, error: 'Teilnehmer unbekannt' });
        const art = empf.auszahlungsArt(body.art);
        if (!art) return send(res, 400, { ok: false, error: 'Bitte die Art wählen (Guthaben-Code, Überweisung oder PayPal).' });
        if (art === 'guthaben' && !u) return send(res, 400, { ok: false, error: 'Das Konto gibt es nicht mehr – einen Guthaben-Code können wir niemandem schicken. Bitte Überweisung oder PayPal wählen.' });
        const n = typeof body.betrag === 'string' ? Number(body.betrag.replace(',', '.')) : body.betrag;
        if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0 || n > 100000 || Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) return send(res, 400, { ok: false, error: 'Betrag: über 0 €, höchstens zwei Nachkommastellen' });
        const r = await auszahlungAnlegen(userId, { betrag: empf.cent(n), art, notiz: clipText(body.notiz, 300), von: adminVon(req)?.name || '' });
        if (r.error) return send(res, r.status || 409, { ok: false, error: r.error });
        // ohne Zustimmung zu den Teilnahmebedingungen (Freischaltung ohne Zustimmung) legt der Inhaber trotzdem an — vermerkt im Protokoll
        console.log(`🤝 Empfehlungsprogramm: Auszahlung ${r.auszahlung.id} über ${money(r.auszahlung.betrag)} von ${wer} angelegt (${art})${u?.empfehlung && !u.empfehlung.zustimmungAt ? ' – Zustimmung zu den Teilnahmebedingungen offen' : ''}`);
        return send(res, 200, await uebersicht());
      }
      if (req.method === 'POST' && p === '/api/admin/empfehlung/auszahlung') {
        const body = await readJson(req, 16 * 1024);
        const id = typeof body.id === 'string' ? body.id.trim().toUpperCase() : '';
        if (!AUSZAHLUNG_ID_RE.test(id)) return send(res, 400, { ok: false, error: 'Ungültige Auszahlung' });
        const aktion = ['ausgezahlt', 'guthaben', 'ablehnen'].includes(body.aktion) ? body.aktion : null;
        if (!aktion) return send(res, 400, { ok: false, error: 'Unbekannte Aktion (ausgezahlt | guthaben | ablehnen)' });
        const notiz = clipText(body.notiz, 300);
        const art = aktion === 'ausgezahlt' ? (['ueberweisung', 'paypal'].includes(body.art) ? body.art : null) : null;
        if (aktion === 'ausgezahlt' && !art) return send(res, 400, { ok: false, error: 'Bitte die Art der Auszahlung wählen (Überweisung oder PayPal) – für ein Guthaben den Knopf „Guthaben-Code erzeugen“ nehmen.' });
        if (aktion === 'ablehnen' && !notiz) return send(res, 400, { ok: false, error: 'Bitte einen Grund für die Ablehnung angeben (Notiz).' });
        let am = new Date().toISOString();
        if (aktion === 'ausgezahlt' && body.datum !== undefined && body.datum !== null && body.datum !== '') {
          const d = String(body.datum);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(Date.parse(`${d}T12:00:00Z`)) || d > heuteBerlin()) return send(res, 400, { ok: false, error: 'Datum der Auszahlung: JJJJ-MM-TT, nicht in der Zukunft' });
          am = `${d}T12:00:00.000Z`;
        }
        const r = await mitAuszahlungen(async () => {
          const a = auszahlungen.find((x) => x.id === id);
          if (!a) return { status: 404, error: 'Auszahlung unbekannt' };
          if (a.status !== 'offen') return { status: 409, error: `Diese Auszahlung ist schon ${empf.AUSZAHLUNG_STATUS[a.status] || a.status} – bitte neu laden.` };
          let u = null;
          const von = adminVon(req)?.name || '';
          if (von) a.erledigtVon = von;   // wer die Auszahlung erledigt hat (Admin-Benutzer) — steht im Admin und im CSV
          if (aktion === 'ablehnen') { a.status = 'abgelehnt'; a.abgelehntAt = am; a.notiz = notiz; }
          else if (aktion === 'ausgezahlt') { a.status = 'ausgezahlt'; a.ausgezahltAt = am; a.ausgezahltArt = art; if (notiz) a.notiz = notiz; }
          else {
            // Guthaben-Code über die vorhandene Guthaben-Logik (wie eine Gutschrift aus einer Reklamation): Restwert bleibt, gilt auch mit Aktion
            u = users.find((x) => x.id === a.userId) || null;
            if (!u) return { status: 409, error: 'Das Konto gibt es nicht mehr – bitte anders auszahlen oder ablehnen.' };
            const code = newCouponCode();
            settings.coupons.push({ code, type: 'fixed', value: euro(a.betrag), minOrder: 0, active: true, mitAktion: true, guthaben: true, note: `Auszahlung ${a.id} (Empfehlungsprogramm)` });
            await saveSettings();
            a.status = 'ausgezahlt'; a.ausgezahltAt = am; a.ausgezahltArt = 'guthaben'; a.guthabenCode = code; if (notiz) a.notiz = notiz;
          }
          await saveAuszahlungen();
          return { a, u };
        });
        if (r.error) return send(res, r.status, { ok: false, error: r.error });
        console.log(`🤝 Empfehlungsprogramm: Auszahlung ${r.a.id} von ${wer} als ${r.a.status} markiert${r.a.guthabenCode ? ` (Guthaben ${r.a.guthabenCode})` : ''}`);
        send(res, 200, await uebersicht());
        if (r.a.guthabenCode && r.u) {
          try {
            const name = kontoMailName(r.u.name);
            const m = empfehlungGuthaben({ user: { name, email: r.u.email }, betrag: r.a.betrag, code: r.a.guthabenCode, settings, baseUrl: baseUrlFor(settings) });
            await mailer.queue({ to: { name, email: r.u.email }, subject: m.subject, text: m.text, html: m.html, kind: 'empfehlung-guthaben', ref: r.a.id });
          } catch (err) { console.error(`Auszahlung ${r.a.id}: Mail mit dem Guthaben-Code fehlgeschlagen:`, err?.message || err); }
        }
        return;
      }
    }

    // --- Widerruf (elektronische Widerrufsfunktion): speichern, Bestellung zuordnen, bestätigen — Antwort immer gleich
    if (req.method === 'POST' && p === '/api/widerruf') {
      let body; try { body = jsonAusAnfrage(await readBody(req, 16 * 1024)); } catch { body = null; }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return send(res, 400, { ok: false, error: 'Ungültige Anfrage' });
      const name = oneLine(body.name, 500);
      const email = oneLine(body.email, 500).toLowerCase();
      const orderId = clipText(body.orderId, 40).toUpperCase().replace(/\s+/g, '');
      const nachricht = String(body.nachricht ?? '').replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f]+/g, ' ').trim();
      if (name.length < 2 || name.length > 120) return send(res, 400, { ok: false, error: 'Bitte gib deinen Namen an (2 bis 120 Zeichen).' });
      if (email.length > 254 || !isEmail(email)) return send(res, 400, { ok: false, error: 'Bitte gib eine gültige E-Mail-Adresse an – dorthin schicken wir die Eingangsbestätigung.' });
      if (emailLokalFehler(email)) return send(res, 400, { ok: false, error: emailLokalFehler(email) });
      if (orderId && !ORDER_ID_RE.test(orderId)) return send(res, 400, { ok: false, error: 'Die Bestellnummer hat nicht das richtige Format (z. B. FS-260927-A1B2C3). Du kannst das Feld auch leer lassen.' });
      if (nachricht.length > 2000) return send(res, 400, { ok: false, error: 'Die Nachricht ist zu lang (höchstens 2000 Zeichen).' });
      if (forgotLimited(`widerruf-ip:${clientIp(req)}`, WIDERRUF_IP_MAX)) {
        const mail = String(settings.company?.email || '').trim();
        return send(res, 429, { ok: false, error: `Zu viele Anfragen – bitte in 15 Minuten noch einmal versuchen${mail ? ` oder schreib uns direkt an ${mail}` : ''}.` });
      }
      // Zuordnung: Bestellung existiert UND die E-Mail stimmt (ohne Groß/Klein) — sonst wird nur die Erklärung gespeichert
      let order = null;
      if (orderId) { try { order = await readOrder(orderId); } catch { order = null; } }
      const orderMatched = !!order && String(order.customer?.email || '').trim().toLowerCase() === email;
      // Eingangsbestätigung je Empfänger höchstens 3 am Tag und insgesamt 30 je Stunde — darüber wird die Erklärung trotzdem gespeichert
      // und dem Shop gemeldet (ein Widerruf geht nie verloren), nur die Mail an die angegebene Adresse entfällt (bestaetigungGebremst).
      // Zugeordnete Widerrufe (Bestellnummer UND Adresse passen) zählen dort nicht mit und werden immer bestätigt — Spam ohne echte
      // Bestellung kann ihnen die Bestätigung nicht nehmen; nur je Bestellung höchstens WIDERRUF_BESTELLUNG_MAX am Tag (Wiederholungen)
      const gebremst = orderMatched
        ? forgotLimited(`widerruf-bestellung:${orderId}`, WIDERRUF_BESTELLUNG_MAX, TAG_MS)
        : rateLimitReached(`widerruf-mail:${email}`, WIDERRUF_MAIL_MAX, TAG_MS) || rateLimitReached('widerruf-alle', WIDERRUF_ALLE_MAX, STUNDE_MS);
      if (!gebremst && !orderMatched) { forgotLimited(`widerruf-mail:${email}`, WIDERRUF_MAIL_MAX, TAG_MS); forgotLimited('widerruf-alle', WIDERRUF_ALLE_MAX, STUNDE_MS); }
      const entry = await withWiderrufe((list) => {
        const w = { ref: newWiderrufRef(list), at: new Date().toISOString(), orderId: orderId || '', name, email, nachricht, orderMatched, status: 'offen', notiz: '', ...(gebremst ? { bestaetigungGebremst: true } : {}) };
        list.push(w);
        return { changed: true, result: w };
      });
      if (orderMatched) {
        const release = await lockOrder(orderId);
        try {
          const o = await readOrder(orderId);
          o.widerrufe.push({ ref: entry.ref, at: entry.at });
          addHistory(o, o.status, `Widerruf ${entry.ref} über die Widerrufsfunktion eingegangen`, 'kunde');
          await writeOrder(o);
        } catch (err) { console.error(`Widerruf ${entry.ref}: Vermerk in ${orderId} fehlgeschlagen:`, err?.message || err); }
        finally { release(); }
      }
      console.log(`↩️  Widerruf ${entry.ref}${orderId ? ` zu ${orderId}` : ''} (${orderMatched ? 'zugeordnet' : 'nicht zugeordnet'})${gebremst ? ' – Eingangsbestätigung gebremst, nur Meldung an den Shop' : ''}`);
      send(res, 200, { ok: true, ref: entry.ref, at: entry.at });
      return runHook('widerruf', entry);
    }

    // --- Anfrage („Farbe anfragen“ / „Individuelles Angebot“): prüfen, bremsen, speichern, Meldung an den Shop — keine Mail an die Kundin
    if (req.method === 'POST' && p === '/api/anfrage') {
      const body = await readJson(req, 16 * 1024);
      const antwortVon = anfrageAntwortAdresse();
      // Falle: das Feld „website“ ist für Menschen unsichtbar — gefüllt → wie Erfolg antworten, nichts speichern, nichts senden
      if (body.website !== undefined && String(body.website).trim()) return send(res, 200, { ok: true, antwortVon });
      const { anfrage, error, feld } = anfrageAus(body);
      if (error) return send(res, 400, { ok: false, error, ...(feld ? { feld } : {}) });
      const ip = clientIp(req), ipKey = `anfrage-ip:${ip}`, n48 = netz48(ip), key48 = n48 ? `anfrage-48:${n48}` : null;
      if (rateLimitReached(ipKey, ANFRAGE_IP_MAX, STUNDE_MS) || (key48 && rateLimitReached(key48, ANFRAGE_48_MAX, STUNDE_MS))
        || rateLimitReached('anfrage-alle', ANFRAGE_ALLE_MAX, STUNDE_MS)) {
        res.setHeader('Retry-After', '3600');
        return send(res, 429, { ok: false, error: `Gerade kommen sehr viele Anfragen an – bitte versuch es später noch einmal${antwortVon ? ` oder schreib uns direkt an ${antwortVon}` : ''}.` });
      }
      forgotLimited(ipKey, ANFRAGE_IP_MAX, STUNDE_MS); if (key48) forgotLimited(key48, ANFRAGE_48_MAX, STUNDE_MS); forgotLimited('anfrage-alle', ANFRAGE_ALLE_MAX, STUNDE_MS);
      const entry = await withAnfragen((list) => {
        const a = { id: newAnfrageId(list), at: new Date().toISOString(), ...anfrage, status: 'offen', erledigtAt: null };
        list.push(a);
        if (list.length > ANFRAGE_MAX) list.splice(0, list.length - ANFRAGE_MAX);   // die ältesten fallen weg
        return { changed: true, result: a };
      });
      console.log(`💬 Anfrage ${entry.id} (${entry.anlass}${entry.farbe ? ` · ${entry.farbe.name}` : ''})`);
      send(res, 200, { ok: true, id: entry.id, antwortVon });
      return runHook('anfrage', entry);
    }

    // --- Galerie (Produktfotos, gepflegt über den Admin)
    if (p === '/api/gallery') {
      const dir = path.join(PUBLIC, 'img', 'gallery');
      if (!existsSync(dir)) return send(res, 200, []);
      const alle = (await readdir(dir)).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
      const klein = galerieKleine(alle);
      return send(res, 200, alle.filter((f) => !klein.has(f)).sort().map((f) => {
        const k = galerieKleinName(f);
        return {
          file: `/img/gallery/${f}`,
          // „logo“ (Desktop-Startseite, Team vertrauen): Logos von Siegeln/Presse — Admin → Startseite lädt sie hoch; sie erscheinen nicht in
          // „Zuhause bei formsam“ (nur galerie) und nicht als Produktfoto (app.js nimmt nur bestellbare Produkte)
          cat: (f.match(/^(eierbecher|vase|galerie|logo)-/) || [, 'galerie'])[1],
          // Handy-Fassung (700 px breit, WebP), falls der Admin sie beim Hochladen erzeugt hat — „Zuhause“ lädt sie am Handy (srcset/sizes)
          ...(klein.has(k) ? { klein: `/img/gallery/${k}` } : {}),
        };
      }));
    }
    // Handy-Fassung eines Galerie-Fotos (PUT, Rumpf = WebP, ≤ 2 MB): der Admin verkleinert im Browser auf 700 px Breite (der Server kommt
    // ohne Bildbibliothek aus) — gespeichert als <Name ohne Endung>-700.webp neben dem Original, nur für ein vorhandenes galerie-Foto
    const mKlein = p.match(/^\/api\/admin\/gallery\/([a-zA-Z0-9._-]+)\/klein$/);
    if (req.method === 'PUT' && mKlein) {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      const name = mKlein[1];
      const galDir = path.join(PUBLIC, 'img', 'gallery');
      if (!/^galerie-[a-zA-Z0-9._-]+\.(jpe?g|png|webp)$/i.test(name) || !existsSync(path.join(galDir, name))
        || galerieKleine(await readdir(galDir)).has(name)) return send(res, 404, { ok: false, error: 'Foto nicht gefunden' });
      const body = await readBody(req, 2 * 1024 * 1024);
      if (body.length < 100 || body.toString('latin1', 0, 4) !== 'RIFF' || body.toString('latin1', 8, 12) !== 'WEBP') return send(res, 400, { ok: false, error: 'Nur WebP' });
      await writeFile(path.join(PUBLIC, 'img', 'gallery', galerieKleinName(name)), body);
      return send(res, 200, { ok: true, klein: `/img/gallery/${galerieKleinName(name)}` });
    }
    const mImg = p.match(/^\/api\/admin\/gallery\/([a-zA-Z0-9._-]+)$/);
    if (req.method === 'PUT' && p === '/api/admin/gallery') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      const cat = ['eierbecher', 'vase', 'galerie', 'logo'].includes(url.searchParams.get('cat')) ? url.searchParams.get('cat') : 'galerie';   // logo: Siegel/Presse (Admin → Startseite)
      const rawName = (url.searchParams.get('name') || 'foto.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');
      if (!/\.(jpe?g|png|webp)$/i.test(rawName)) return send(res, 400, { ok: false, error: 'Nur JPG/PNG/WebP' });
      const body = await readBody(req, 10 * 1024 * 1024);
      if (body.length < 100) return send(res, 400, { ok: false, error: 'Leere Datei' });
      const dir = path.join(PUBLIC, 'img', 'gallery');
      await mkdir(dir, { recursive: true });
      const fname = `${cat}-${Date.now().toString(36)}-${rawName}`;
      await writeFile(path.join(dir, fname), body);
      return send(res, 200, { ok: true, file: `/img/gallery/${fname}` });
    }
    if (req.method === 'DELETE' && mImg) {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      const galDir = path.join(PUBLIC, 'img', 'gallery'), file = path.join(galDir, mImg[1]);
      // Handy-Fassung mit weg — außer die gelöschte Datei ist selbst eine (dann bleibt das Original); vor dem Löschen geprüft
      const istKlein = existsSync(galDir) && galerieKleine(await readdir(galDir)).has(mImg[1]);
      if (existsSync(file)) await rm(file);
      const klein = path.join(galDir, galerieKleinName(mImg[1]));
      if (!istKlein && existsSync(klein)) await rm(klein);
      return send(res, 200, { ok: true });
    }

    // --- Design-Codes: speichern (POST) & laden (GET /api/design/CODE)
    if (req.method === 'POST' && p === '/api/design') {
      const cfg = (await readJson(req, 64 * 1024)).config;
      if (!cfg || !['vase', 'eierbecher'].includes(cfg.product)) return send(res, 400, { ok: false, error: 'Ungültiges Design' });
      let dc;
      try { dc = designCode(cfg); } catch { return send(res, 400, { ok: false, error: 'Ungültiges Design' }); }   // z. B. customPoints [null]
      const { code, canon, isNew } = dc;
      if (isNew) {
        // Neue Codes nur mit Werten, die der Konfigurator erzeugen kann (lib/eingaben.js) und für bestellbare Produkte —
        // bestehende Codes bleiben unverändert gültig (gleiches Design = gleicher Code)
        const k = pruefeKonfig(cfg, { farbeBekannt: (id) => (settings.colors || []).some((c) => c?.id === id) });
        if (k) return send(res, 400, { ok: false, error: `Ungültiges Design (${KONFIG_LABEL[k] || k})` });
        if (!produktAktiv(cfg.product)) return send(res, 400, { ok: false, error: EIERBECHER_GESPERRT });
        // nur neue Codes zählen (je IP und insgesamt je Stunde) — ein schon bekanntes Design kostet keinen Speicher. Ist die
        // Gesamtgrenze erreicht, hat jede IP nur noch DESIGN_IP_KNAPP je Stunde (wie die Admin-Gesamtbremse): Wer schon viele
        // angelegt hat, ist gebremst, alle anderen speichern weiter — wenige Adressen sperren den Konfigurator nicht für alle
        const knapp = rateLimitReached('design-alle', DESIGN_ALLE_MAX, STUNDE_MS);
        if (forgotLimited(`design:${clientIp(req)}`, knapp ? DESIGN_IP_KNAPP : DESIGN_IP_MAX, STUNDE_MS)) return send(res, 429, GEBREMST());
        forgotLimited('design-alle', DESIGN_ALLE_MAX, STUNDE_MS);
        designs[code] = { config: canon, createdAt: Date.now(), loads: 0 };
        await saveDesigns();
      }
      return send(res, 200, { ok: true, code });
    }
    const mDesign = p.match(/^\/api\/design\/([A-Za-z0-9-]{4,40})$/);
    if (req.method === 'GET' && mDesign) {
      const code = normalizeCode(mDesign[1]);
      const d = designs[code];
      // Fehlgriffe je IP (CODE_FEHL_MAX in 15 Minuten, dann 429): bremst das Durchprobieren von Codes (Gravurtexte); bekannte zählen nie
      if (!d) return codeFehlgriff(req, res, 'design', 'Diesen Design-Code gibt es nicht – bitte prüfen (z. B. B statt 8).');
      d.loads = (d.loads || 0) + 1; d.lastLoad = Date.now();
      designZaehlerOffen = true;   // gespeichert wird gebündelt (DESIGN_ZAEHLER_MS)
      return send(res, 200, { ok: true, code, config: d.config });
    }

    // --- Vorschaubild eines Designs (PUT: data-URL JPEG vom Client, GET: Bild)
    const mThumb = p.match(/^\/api\/design\/([A-Za-z0-9-]{4,40})\/thumb$/);
    if (mThumb) {
      const code = normalizeCode(mThumb[1]);
      const file = path.join(THUMBS, `${code}.jpg`);
      if (req.method === 'PUT') {
        if (!designs[code]) return send(res, 404, { ok: false, error: 'Design unbekannt' });
        if (forgotLimited(`thumb:${clientIp(req)}`, THUMB_IP_MAX, STUNDE_MS)) return send(res, 429, GEBREMST());
        const raw = (await readBody(req, 120 * 1024)).toString('utf8');
        const m = raw.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
        const jpeg = m ? Buffer.from(m[1], 'base64') : null;
        if (!jpeg || jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8 || jpeg[2] !== 0xff) return send(res, 400, { ok: false, error: 'Nur JPEG (data-URL)' });
        // Nur das erste Bild gilt: es entsteht aus derselben Konfiguration wie jedes spätere — so kann niemand das Vorschaubild
        // eines fremden Codes (geteilte Listen) austauschen. Erst vollständig in eine Temp-Datei schreiben, dann per link()
        // anlegen: das schlägt fehl, wenn es die Datei schon gibt (wie 'wx'), und niemand sieht ein halbes Bild (wie writeFileAtomic).
        await mkdir(THUMBS, { recursive: true });
        const tmp = `${file}.${process.pid}.${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}.tmp`;
        try {
          await writeFile(tmp, jpeg);
          await link(tmp, file);
        } catch (err) {
          if (err?.code === 'EEXIST') return send(res, 200, { ok: true, vorhanden: true });
          throw err;
        } finally { await rm(tmp, { force: true }).catch(() => {}); }
        return send(res, 200, { ok: true });
      }
      if (req.method === 'GET') {
        // Fehlgriff = unbekannter Code ohne Bild (wie GET /api/design/<CODE>); ein fehlendes Bild zu einem bekannten Code zählt nicht
        if (!existsSync(file)) {
          if (!designs[code]) return codeFehlgriff(req, res, 'design', null);
          res.writeHead(404); return res.end();
        }
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600' });
        return res.end(await readFile(file));
      }
      // Admin (Produktfotos & Galerie → Vorschaubild eines Design-Codes): verunglücktes oder vorab fremd belegtes Bild entfernen —
      // sobald der Code im Shop geöffnet (?d=, Code eingeben, Listeneintrag — app.js applyDesign) oder gespeichert wird, lädt der
      // Browser ein neues hoch (nur für den leeren Platz)
      if (req.method === 'DELETE') {
        if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
        if (!designs[code]) return send(res, 404, { ok: false, error: 'Diesen Design-Code gibt es nicht' });
        const entfernt = existsSync(file);
        await rm(file, { force: true });
        return send(res, 200, { ok: true, entfernt });
      }
    }

    // --- Design-Listen
    if (req.method === 'POST' && p === '/api/list') {
      if (forgotLimited(`liste:${clientIp(req)}`, LISTE_IP_MAX, STUNDE_MS)) return send(res, 429, GEBREMST());
      const b = await readJson(req, 64 * 1024);
      const name = (typeof b.name === 'string' ? oneLine(b.name, 60) : '') || 'Meine Liste';
      const code = newListCode();
      const token = crypto.randomBytes(16).toString('hex');
      const l = {
        code, token, name, occasion: LIST_OCCASIONS.includes(b.occasion) ? b.occasion : 'sonstiges',
        note: typeof b.note === 'string' ? clipText(b.note, 300) : '', items: cleanListItems(b.items),
        createdAt: Date.now(), updatedAt: Date.now(),
      };
      lists[code] = l;
      await saveLists();
      return send(res, 200, { ok: true, code, token, list: publicList(l) });
    }
    const mList = p.match(/^\/api\/list\/([A-Za-z0-9-]{4,20})$/);
    if (mList) {
      const code = normalizeCode(mList[1]);
      const l = lists[code];
      // Listen tragen Namen und Notizen (Hochzeit, Ort, Datum): Fehlgriffe je IP zählen (CODE_FEHL_MAX in 15 Minuten, dann 429)
      if (!l) return codeFehlgriff(req, res, 'liste', 'Diese Liste gibt es nicht – bitte den Code prüfen.');
      if (req.method === 'GET') return send(res, 200, { ok: true, list: publicList(l) });
      if (forgotLimited(`liste-aendern:${clientIp(req)}`, LISTE_AENDERN_IP_MAX, STUNDE_MS)) return send(res, 429, GEBREMST());
      const b = await readJson(req, 64 * 1024);
      if (!b.token || b.token !== l.token) return send(res, 403, { ok: false, error: 'Nur der Besitzer kann diese Liste ändern.' });
      if (req.method === 'DELETE') { delete lists[code]; await saveLists(); return send(res, 200, { ok: true }); }
      if (req.method === 'PUT') {
        if (b.name !== undefined) l.name = oneLine(typeof b.name === 'string' ? b.name : '', 60) || l.name;
        if (b.occasion !== undefined && LIST_OCCASIONS.includes(b.occasion)) l.occasion = b.occasion;
        if (b.note !== undefined) l.note = typeof b.note === 'string' ? clipText(b.note, 300) : '';
        if (b.items !== undefined) l.items = cleanListItems(b.items);
        l.updatedAt = Date.now();
        await saveLists();
        return send(res, 200, { ok: true, list: publicList(l) });
      }
    }

    // --- Entwürfe-Galerie: öffentliche Liste, Einzelabruf, Herz, Einreichen/Zurückziehen (Konto), Moderation (Admin) — galerieRoute
    if (p === '/api/galerie' || p.startsWith('/api/galerie/') || p === '/api/admin/galerie' || p === '/api/admin/galerie-neu') {
      if (await galerieRoute(req, res, p, url) !== false) return;
    }

    // Farben im Shop: aktive; lieferzeit = eigene Lieferzeit der Farbe ('' = allgemeine), aufAnfrage = sichtbar, aber nur anzufragen
    // (ältere Shop-Tabs kennen beides nicht: sie bieten die Farbe normal an, die Kasse lehnt sie dann mit Meldung ab — farbSperre)
    if (p === '/api/colors') {
      return send(res, 200, oeffentlicheFarben());
    }
    if (req.method === 'POST' && p === '/api/quote') {
      const { items, couponCode, email: rohEmail } = await readJson(req);
      // optional die E-Mail aus der Kasse: dann zählen beim Gutschein mit Höchstzahl auch offene Kassen anderer Kundinnen (wie /api/checkout)
      const email = typeof rohEmail === 'string' && isEmail(rohEmail) ? rohEmail.trim().toLowerCase() : null;
      if (Array.isArray(items) && items.length > MAX_POSITIONEN) return send(res, 400, { ok: false, error: `Höchstens ${MAX_POSITIONEN} verschiedene Designs pro Bestellung – bitte teil deine Bestellung auf.` });
      const sperre = (Array.isArray(items) && positionenFehler(items)) || produktSperre(items) || farbSperre(items);
      if (sperre) return send(res, 400, { ok: false, error: sperre });
      // Empfehlungsprogramm: Partner-Code im Gutscheinfeld — eigener Code nur über das angemeldete Konto erkannt (nicht über die E-Mail:
      // sonst verriete die Vorschau, welche Adresse zu einem öffentlichen Code gehört); unbekannte Codes zählen in der Bremse
      const ip = clientIp(req);
      const t = computeTotals(Array.isArray(items) ? items : [], couponCode, { email, accountId: userFromReq(req)?.id || null, codePruefung: !empfFehlGebremst(ip) });
      if (t.codeUnbekannt) empfFehlZaehlen(ip);
      return send(res, 200, {
        ok: true,
        lines: t.lines.map((l) => ({ qty: l.qty, unit: l.unit, off: l.off, line: l.line, parts: l.parts, color: l.color, uvp: l.uvp, aktionProzent: l.aktionProzent, aktionBetrag: l.aktionBetrag, aktionName: l.aktionName, aktionId: l.aktionId, setOff: l.setOff })),
        subtotal: t.subtotal,
        sets: t.sets, setRabatt: t.setRabatt,   // Set-Rabatte [{ id, name, anzahl, off }] und ihre Summe (vor dem Gutschein, kein Gutschein)
        coupon: t.coupon, couponValid: couponCode ? !!t.coupon : null,
        couponError: t.couponError,   // Grund, wenn ein bekannter Code nicht gilt (Aktion, Mindestbestellwert, aufgebraucht)
        aktionen: t.aktionen,         // [{ id, name, prozent, ersparnis, produkte, muster }] je Aktion mit betroffener Zeile (Ersparnis absteigend)
        aktion: t.aktion,             // aktionen[0] | null
        shipping: t.shipping, total: t.total,
        // Zuordnung über einen Partner-Code (auch bei Rabatt 0 oder nicht kombinierbarer Aktion) — nie die Konto-ID der Person
        empfehlung: t.empfehlung ? { code: t.empfehlung.code, alias: t.empfehlung.alias, rabatt: t.empfehlung.rabatt, mitAktion: t.empfehlung.mitAktion } : null,
      });
    }
    if (req.method === 'POST' && p === '/api/checkout') return await handleCheckout(req, res);
    const mUp = p.match(/^\/api\/order\/([A-Z0-9-]+)\/stl\/(\d+)$/);
    if (req.method === 'PUT' && mUp) return await handleStlUpload(req, res, mUp[1], mUp[2], url);
    const mDone = p.match(/^\/api\/order\/([A-Z0-9-]+)\/complete$/);
    if (req.method === 'POST' && mDone) return await handleComplete(req, res, mDone[1], url);
    // Kasse nach einem Abschluss ohne Antwort (Netz/Proxy): ist die Bestellung schon abgeschlossen? Nur mit Schlüssel, ändert nichts;
    // ein gerade laufender Abschluss wird abgewartet (Sperre der Bestellung) — sonst entstünde nach einer Änderung eine zweite
    const mStand = p.match(/^\/api\/order\/([A-Z0-9-]+)\/stand$/);
    if (req.method === 'GET' && mStand) {
      let order = null;
      if (ORDER_ID_RE.test(mStand[1])) { const release = await lockOrder(mStand[1]); try { order = await readOrder(mStand[1]); } catch { order = null; } finally { release(); } }
      const z = orderZugriff(req, url, order, kasseOffen);
      if (z !== 'ok') return z === 'gesperrt' ? send(res, 429, TOO_MANY) : send(res, 404, { ok: false, error: 'Bestellung unbekannt' });
      return send(res, 200, { ok: true, abgeschlossen: !!order.completedAt, storniert: order.status === 'storniert' });
    }

    // --- PayPal
    if (req.method === 'POST' && p === '/api/paypal/create') {
      if (!paypalEnabled()) return send(res, 400, { ok: false, error: 'PayPal nicht aktiviert' });
      let data; try { data = jsonAusAnfrage(await readBody(req)); } catch { data = null; }
      if (!data || typeof data !== 'object' || Array.isArray(data)) return send(res, 400, { ok: false, error: 'Ungültige Anfrage' });
      const ip = clientIp(req);
      // Vor der Zahlung genau die Prüfungen des Checkouts (Adresse, 1–20 Positionen, Sperren, Vereinbarung, Gutschein, angezeigter
      // Betrag) — sonst wäre bezahlt, die Bestellung aber abgelehnt. Gutschein mit Höchstzahl bzw. Guthaben: eigene, nicht eingezogene
      // PayPal-Zahlungen zählen für die Kundin nicht (Fenster geschlossen, zweiter Tab, anderes Gerät), fremde je E-Mail-Adresse einmal
      // (couponEinloesungen/couponRest) — doppelt eingelöst wird trotzdem nie: das prüft der Einzug (paypalEinzugSperre)
      const k = pruefeKasse(data, { accountId: userFromReq(req)?.id || null, bremseIp: ip });
      if (k.error) return send(res, k.status, { ok: false, error: k.error, ...(k.code ? { code: k.code, total: k.total } : {}), ...(k.lieferzeit ? { lieferzeit: k.lieferzeit } : {}), ...(k.feld ? { feld: k.feld } : {}) });
      if (forgotLimited(`kasse:${ip}`, KASSE_IP_MAX, STUNDE_MS)) return send(res, 429, GEBREMST());   // wie /api/checkout
      const t = k.totals;
      // 0 € (Gutschein/Guthaben deckt alles): PayPal nimmt keine Zahlung über 0,00 € an — die Kasse bestellt dann ohne Zahlung
      if (!(t.total > 0)) return send(res, 400, { ok: false, error: 'Es ist nichts zu zahlen – bitte bestell über „Zahlungspflichtig bestellen“ ohne PayPal.' });
      // Höchstzahl: Bremse je IP und Code wie /api/checkout (verschiedene E-Mail-Adressen — wiederholte Klicks derselben Kundin zählen nicht)
      const gcH = t.coupon && !t.coupon.guthaben ? couponByCode(t.coupon.code) : null;
      if (gcH?.maxEinloesungen > 0 && hoechstzahlGebremst(ip, gcH, k.customer.email)) return send(res, 429, HOECHSTZAHL_GEBREMST(gcH));
      // Guthaben bzw. Platz sofort reservieren, vor dem ersten await (vorläufige Kennung): Sonst sähen zwei gleichzeitige Kassen den letzten
      // Platz bzw. den Rest eines Guthabens beide noch frei, solange PayPal antwortet. Nach der Antwort gilt die Reservierung für die
      // PayPal-Order-ID (wie eine offene Kasse, 2 Stunden ab jetzt); scheitert die Anlage (auch paypalToken), wird sie gelöst.
      const at = new Date().toISOString();
      let vorlaeufig = t.coupon?.guthaben || gcH?.maxEinloesungen > 0 ? `paypal:neu-${crypto.randomBytes(8).toString('hex')}` : null;
      if (vorlaeufig) paypalReservieren(vorlaeufig, t.coupon, k.customer.email);
      try {
        const token = await paypalToken();
        const r = await paypalFetch(`/v2/checkout/orders`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            intent: 'CAPTURE',
            purchase_units: [{ amount: { currency_code: settings.pricing.currency, value: t.total.toFixed(2) }, description: `formsam – individuell gestaltete ${warenWort(t.lines)}, 3D-gedruckt` }],
          }),
        });
        const j = await r.json();
        if (!r.ok || !j?.id) return send(res, 500, { ok: false, error: j?.message || 'PayPal-Fehler' });
        // Preisgarantie ab hier (siehe paypalPending)
        paypalPendingAufraeumen();
        // lieferzeit: wie die Summen ab hier garantiert (die Kasse hat sie so angezeigt) — order.lieferzeit nach dem Einzug; kunde für
        // die Reservierung beim Einzug und die Meldung eines unklaren Einzugs
        paypalPending.set(String(j.id), { hash: kasseHash(k.items, data.couponCode), totals: t, lieferzeit: k.lieferzeit, beschaffenheitAt: at, at: Date.now(),
          kunde: { name: k.customer.name, email: k.customer.email } });
        if (vorlaeufig) {
          untrackCouponUse(vorlaeufig);
          paypalReservieren(`paypal:${j.id}`, t.coupon, k.customer.email);
          vorlaeufig = null;
        }
        return send(res, 200, { ok: true, id: j.id });
      } finally {
        if (vorlaeufig) untrackCouponUse(vorlaeufig);
      }
    }
    // Zahlung einziehen: nur bei aktivem PayPal und nur für Zahlungen, die dieser Shop gerade angelegt hat (paypalPending, 3 Stunden,
    // /api/paypal/create ist je IP gebremst). Eine ID, die der Shop nicht (mehr) kennt (Preisgarantie abgelaufen, abgelehnt, Neustart
    // ohne Vermerk), wird nie eingezogen — und nie ungeprüft „es wurde nichts abgebucht“: Nachfrage bei PayPal (verifyPaypalCapture, je
    // Anschluss gebremst, nur Fehlgriffe zählen — PAYPAL_UNBEKANNT_IP_MAX): eingezogen → im Capture-Speicher, 200 (der Checkout rechnet
    // ohne Preisgarantie neu wie bei Vorkasse: Betrag gegen den neuen Preis, Höchstzahl und Guthaben gegen die festen Einlösungen, sonst
    // automatische Erstattung); sicher nicht eingezogen (abgelehnt, PayPal kennt sie nicht, Order ohne Einzug) → 404 wie bisher;
    // Nachfrage gescheitert → 502 'unklar'. Schon eingezogen → 200 ohne neuen Aufruf;
    // gleichzeitige Aufrufe derselben ID teilen sich einen. Gutschein mit Höchstzahl bzw. Guthaben: passt die Einlösung nicht mehr
    // (paypalEinzugSperre) → 409 code 'gutschein', PayPal wird nicht aufgerufen, nichts abgebucht, die ID ist verbraucht.
    // Antwort von PayPal → Ergebnis:
    //   Einzug COMPLETED/PENDING (paypalEinzugAus)                                    → 'eingezogen' (200, PENDING mit ausstehend: true)
    //   Einzug DECLINED/FAILED bzw. erstattet (paypalEinzugAbgelehnt), INSTRUMENT_DECLINED → 'abgelehnt' (502, nichts abgebucht, ID verbraucht)
    //   4xx sonst, Order nicht COMPLETED, kein Zugriffstoken (nichts an PayPal geschickt) → 'fehler' (502, sicher nichts abgebucht)
    //   5xx, Zeitlimit/Netzfehler, unlesbare Antwort, ORDER_ALREADY_CAPTURED, Order COMPLETED ohne Einzug in der (kurzen) Antwort
    //     → Nachfrage bei PayPal (verifyPaypalCapture, dieselbe Regel): eingezogen bzw. abgelehnt — bleibt es offen → 'unklar' (502
    //     code 'unklar'): Die ID bleibt einziehbar, die Kasse zieht DIESELBE Zahlung noch einmal ein (nie eine neue), der Shop bekommt
    //     einen Hinweis mit der PayPal-ID (paypalUnklarMelden). Der Einzug bittet mit „Prefer: return=representation“ um die
    //     vollständige Antwort (PayPal-Standard ist die kurze ohne Einzug).
    // Jeder Einzug ist vor dem Aufruf bei PayPal in data/paypal-unklar.json vermerkt (paypalEinzugVermerken) — ein Neustart mitten im
    // Einzug macht ihn unklar statt unbekannt. Nach einem unklaren bzw. unterbrochenen Versuch derselben ID (paypalUnklar) nie „nichts
    // abgebucht“: statt 'fehler' (4xx, Order nicht COMPLETED, kein Zugriffstoken) wird nachgefragt bzw. 'unklar' geantwortet, keine neue
    // Gutschein-Prüfung, die ID bleibt über die Preisgarantie hinaus einziehbar (auch nach einem Neustart) — erst eingezogen, abgelehnt
    // bzw. eine Nachfrage ohne Einzug (paypalUnklarKlaeren: 10-Minuten-Aufräumen, Admin „Bei PayPal prüfen“) klärt es.
    const mCap = p.match(/^\/api\/paypal\/capture\/([A-Z0-9]+)$/i);
    if (req.method === 'POST' && mCap) {
      if (!paypalEnabled()) return send(res, 400, { ok: false, error: 'PayPal nicht aktiviert' });
      const id = mCap[1];
      const eingezogen = () => send(res, 200, { ok: true, ...(paypalCaptureAusstehend(paypalCaptures[id]) ? { ausstehend: true } : {}) });
      // hängt schon an einer Bestellung (auch ohne Speicher-Eintrag): eingezogen — der Checkout antwortet dann mit der Bestellung bzw. 400
      if (paypalCaptures[id] || paypalVerbraucht.has(id)) return eingezogen();
      paypalPendingAufraeumen();
      const pend = PAYPAL_ID_RE.test(id) ? paypalPending.get(id) : null;
      const ungueltig = () => send(res, 404, { ok: false, error: 'Diese PayPal-Zahlung ist nicht (mehr) gültig – es wurde nichts abgebucht. Bitte starte die Bezahlung noch einmal.' });
      if (!pend && !PAYPAL_ID_RE.test(id)) return ungueltig();
      if (!pend) {
        const bremse = `paypal-unbekannt:${clientIp(req)}`, platz = bremsePlatz(bremse, PAYPAL_UNBEKANNT_IP_MAX, STUNDE_MS);
        if (!platz) return send(res, 429, GEBREMST('später'));
        try {
          const cap = await verifyPaypalCapture(id);
          await saveCaptures();
          bremseFrei(bremse, platz);
          console.warn(`💶 PayPal ${id}: Einzug einer Zahlung, die der Shop nicht (mehr) kennt – PayPal hat ${cap.amount} ${cap.currency} abgebucht, der Checkout rechnet ohne Preisgarantie`);
          return eingezogen();
        } catch (err) {
          if (err?.abgelehnt || err?.keinEinzug) return ungueltig();
          console.warn(`❓ PayPal ${id}: Einzug einer unbekannten Zahlung, Nachfrage gescheitert (${err?.message || err})`);
          return send(res, 502, { ok: false, code: 'unklar', error: PAYPAL_UNKLAR });
        }
      }
      let lauf = paypalEinzug.get(id);
      if (!lauf) {
        // Einzug schon einmal unklar geblieben: Der erste Versuch kann durch sein — seine Reservierung zählt seitdem fest (keine neue
        // Prüfung), und lehnt PayPal diesen Versuch ab (401, anderer 4xx, kein Zugriffstoken), heißt das nicht „nichts abgebucht“:
        // nachfragen statt 'fehler' (bleibt es offen → wieder 'unklar', die ID bleibt einziehbar, der Hinweis bleibt)
        const vorherUnklar = paypalUnklar.has(id);
        // Gutschein mit Höchstzahl bzw. Guthaben: passt die Einlösung jetzt noch? (synchron, vor dem ersten await) — sonst gar nicht einziehen
        const sperre = paypalEinzugSperre(id, pend, { nurMerken: vorherUnklar });
        if (sperre) {
          paypalPending.delete(id);
          untrackCouponUse(`paypal:${id}`);
          console.warn(`🎟️  PayPal ${id}: nicht eingezogen – ${sperre}`);
          return send(res, 409, { ok: false, code: 'gutschein', error: sperre });
        }
        lauf = (async () => {
          let token;
          try {
            // erst dauerhaft vermerken (laeuft), dann PayPal aufrufen — sonst ginge ein Einzug bei einem Neustart spurlos verloren
            await paypalEinzugVermerken(id, pend);
            token = await paypalToken();
          } catch (err) {
            console.error(`PayPal: Einzug ${id} nicht begonnen (${err?.message || err}) – nichts eingezogen`);
            return vorherUnklar ? 'unklar' : 'fehler';
          }
          try {
            // Prefer: vollständige Antwort mit dem Einzug (PayPal-Standard ist return=minimal: nur id, status, links)
            const r = await paypalFetch(`/v2/checkout/orders/${id}/capture`, {
              method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
            });
            const j = await r.json().catch(() => null);
            if (r.ok && j) {
              // Eingelöste Zahlung merken (mit Status des Einzugs) — der Checkout prüft dagegen (Betrag, Währung, einmalige Verwendung)
              const einzug = paypalEinzugAus(j);
              if (einzug) {
                if (!paypalCaptures[id]) { paypalCaptures[id] = paypalCaptureEintrag(einzug); await saveCaptures(); }
                if (einzug.status === 'PENDING') console.warn(`⏳ PayPal ${id}: Einzug in Prüfung bei PayPal (${einzug.grund || 'ohne Grund'}) – Bestellung bleibt unbezahlt`);
                return 'eingezogen';
              }
              if (paypalEinzugAbgelehnt(j)) {
                const e = j.purchase_units[0].payments.captures[0];
                console.warn(`⛔ PayPal ${id}: Einzug ${e.status}${e.status_details?.reason ? ` (${e.status_details.reason})` : ''} – nicht angenommen, nichts abgebucht`);
                return 'abgelehnt';
              }
              // Order COMPLETED, aber kein Einzug in der Antwort: PayPal hat womöglich eingezogen → nachfragen (GET liefert die ganze Order)
              if (j.status !== 'COMPLETED' && !vorherUnklar) return 'fehler';
              console.warn(`PayPal ${id}: Order ${j.status} ohne Einzug in der Antwort – frage den Stand nach`);
            } else if (r.ok || r.status >= 500) {
              // Serverfehler bei PayPal (bzw. Antwort nicht lesbar): Der Einzug kann trotzdem durch sein → nachfragen
              console.warn(`PayPal ${id}: Einzug mit HTTP ${r.status}${r.ok ? ' ohne lesbare Antwort' : ''} – frage den Stand nach`);
            } else {
              const issue = j?.details?.[0]?.issue;
              if (issue === 'INSTRUMENT_DECLINED') return 'abgelehnt';
              // schon eingezogen bzw. ein früherer Einzug läuft bei PayPal noch → nachfragen (bleibt es offen: 'unklar', nie „nichts abgebucht“)
              if (!PAYPAL_EINZUG_LAEUFT_ISSUES.includes(issue)) {
                console.warn(`PayPal ${id}: Einzug mit HTTP ${r.status}${issue ? ` (${issue})` : ''} – ${vorherUnklar ? 'der erste Versuch blieb unklar, frage den Stand nach' : 'nichts eingezogen'}`);
                if (!vorherUnklar) return 'fehler';
              }
            }
          } catch (err) { console.error(`PayPal: Einzug ${id} ohne Antwort (${err?.message || err}) – frage den Stand nach`); }
          try { await verifyPaypalCapture(id); await saveCaptures(); return 'eingezogen'; } catch (err) {
            if (err?.abgelehnt) return 'abgelehnt';
            console.error(`❓ PayPal ${id}: Einzug unklar – auch die Nachfrage klärt ihn nicht (${err?.message || err})`);
            return 'unklar';
          }
        })().then(async (erg) => {
          // unklar → melden (vor der Antwort gespeichert); eindeutig → Vermerk weg — nach einem unklaren Versuch eingezogen: die
          // Preisgarantie gilt ab jetzt (sie kann längst abgelaufen sein, der Checkout folgt gleich)
          if (erg === 'unklar') await paypalUnklarMelden(id, pend);
          else {
            if (erg === 'eingezogen' && vorherUnklar) pend.at = Date.now();
            paypalUnklarErledigt(id);
          }
          return erg;
        });
        paypalEinzug.set(id, lauf);
        lauf.finally(() => {
          paypalEinzug.delete(id);
          if (!paypalPending.has(id)) untrackCouponUse(`paypal:${id}`);   // inzwischen verbraucht (abgelehnt)
        });
      }
      const erg = await lauf;
      if (erg === 'eingezogen') return eingezogen();
      if (erg === 'abgelehnt') {
        // Diese Zahlung kommt nicht mehr zustande: ID verbraucht (ein weiterer Einzug → 404), Guthaben bzw. Platz eines Gutscheins frei
        paypalPending.delete(id);
        untrackCouponUse(`paypal:${id}`);
        return send(res, 502, { ok: false, code: 'abgelehnt', error: 'PayPal hat die Zahlung abgelehnt – es wurde nichts abgebucht. Bitte versuch es noch einmal (in PayPal z. B. mit einer anderen Zahlungsquelle) oder bezahl per Überweisung.' });
      }
      if (erg === 'unklar') {
        // Das Geld kann da sein: ID bleibt einziehbar (auch über die Preisgarantie hinaus und nach einem Neustart), die Reservierung
        // bleibt fest (einzug) — bis ein weiterer Einzug bzw. eine Nachfrage es klärt (gemeldet und gespeichert im Einzug oben)
        return send(res, 502, { ok: false, code: 'unklar', error: PAYPAL_UNKLAR });
      }
      // 'fehler' (nie nach einem unklaren Versuch): sicher nicht eingezogen — die Reservierung zählt wieder wie vorher; ein neuer Versuch darf neu beginnen
      paypalEinzugFrei(id);
      return send(res, 502, { ok: false, code: 'fehler', error: 'Die Zahlung wurde nicht abgeschlossen – es wurde nichts abgebucht. Bitte versuch es noch einmal oder bezahl per Überweisung.' });
    }

    // --- Admin-API
    const orderIdOk = (id) => typeof id === 'string' && /^[A-Z0-9-]+$/.test(id);
    if (p === '/api/admin/data') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      const orders = await listOrders();
      return send(res, 200, {
        ok: true, settings: adminSettingsView(), orders,
        statuses: STATUSES, statusLabels: STATUS_LABELS, carriers: CARRIER_LABELS, normalHeight: NORMAL_HEIGHT,
        mailStatuses: Object.keys(STATUS_MAIL),   // Status mit Mail-Vorlage (Admin blendet Status-Mail-Knöpfe danach ein)
        reklaStatus: REKLA_STATUS, reklaArt: REKLA_ART, reklaPhases: REKLA_PHASES,
        aktionen: aktiveAktionen().map(publicAktion), aktion: publicAktion(aktiveAktion()), serverNow: new Date().toISOString(),   // Übersicht: alle laufenden Aktionen + Countdown
        // Aktionen laut Preis-Historie (auch gelöschte) — Hinweis im Bereich Aktionen: Vor-Aktion < 30 Tage vor dem Start (§ 11 PAngV)
        aktionenHistorie: historieAktionen(),
        // erledigte Erstattungen/Gutschriften (kein Nachdruck) — Umsatz-KPIs ziehen sie ab
        kpi: { erstattet: Math.round(orders.reduce((s, o) => s + refundAmount(o), 0) * 100) / 100, erstattungen: orders.filter((o) => refundAmount(o) > 0).length },
        info: { node: process.version, uptime: Math.round(process.uptime()), startedAt: SERVER_STARTED },
        // Hinweise für die Übersicht (z. B. fehlende Steuernummer bei Rechnungen mit USt) + Zahl offener Widerrufe
        hinweise: [...settingsHinweise(), ...paypalHinweise()],
        // PayPal-Zahlungen mit ungeklärtem Einzug (stehen in hinweise) — der Admin hängt dort „Bei PayPal prüfen“ an
        paypalUnklar: paypalHinweisIds(),
        // Restwert je Guthaben-Gutschein (Gutschrift aus Reklamation) — Admin zeigt ihn in der Gutschein-Tabelle
        couponRest: guthabenRest(),
        widerrufeOffen: await withWiderrufe((list) => ({ result: list.filter((w) => w.status !== 'erledigt').length })).catch(() => 0),
        anfragenOffen: await withAnfragen((list) => ({ result: list.filter((a) => a.status !== 'erledigt').length })).catch(() => 0),
      });
    }
    // Admin-Hinweis „Einzug unklar/unterbrochen“: „Bei PayPal prüfen“ → dieselbe Nachfrage wie im 10-Minuten-Aufräumen (paypalUnklarKlaeren)
    // → { ok, ergebnis: 'eingezogen'|'abgelehnt'|'kein'|'frueh'|'unklar'|'laeuft'|'erledigt', text }. Ist PayPal nicht erreichbar, darf der Inhaber
    // nach einem Blick in sein PayPal-Konto freigeben (freigeben: true — nur Inhaber; wie „kein Einzug“). Protokollzeile mit dem Benutzer.
    if (req.method === 'POST' && p === '/api/admin/paypal-pruefen') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      const b = await readJson(req, 4 * 1024);
      const id = String(b?.id || ''), freigeben = b?.freigeben === true;
      if (freigeben && !isInhaber(req)) return send(res, 403, NUR_INHABER_FEHLER);
      if (!PAYPAL_ID_RE.test(id)) return send(res, 400, { ok: false, error: 'Ungültige PayPal-ID' });
      const ergebnis = await paypalUnklarKlaeren(id, { freigeben });
      console.log(`💶 PayPal ${id}: ${freigeben ? 'als nicht abgebucht freigegeben' : 'bei PayPal geprüft'} von ${adminName(req)} → ${ergebnis}`);
      const text = {
        eingezogen: `PayPal hat die Zahlung ${id} abgebucht. Gibt es keine Bestellung dazu, steht sie gleich unter „gehört zu keiner Bestellung“ – bitte erstatten oder der Kundschaft schreiben.`,
        abgelehnt: `PayPal hat die Zahlung ${id} abgelehnt – es wurde nichts abgebucht. Ein Gutschein bzw. Guthaben daran ist wieder frei.`,
        kein: `${freigeben ? `Freigegeben: Die Zahlung ${id} gilt als nicht abgebucht.` : `Bei PayPal ist zur Zahlung ${id} nichts abgebucht.`} Ein Gutschein bzw. Guthaben daran zählt nicht mehr fest – wie bei einer abgebrochenen PayPal-Kasse.`,
        frueh: freigeben
          ? `Freigeben geht erst 10 Minuten nach dem letzten Einzugsversuch – bis dahin kann PayPal die Zahlung ${id} noch abbuchen. Bitte dann noch einmal in dein PayPal-Konto schauen.`
          : `Bei PayPal ist zur Zahlung ${id} noch nichts abgebucht – PayPal kann den Einzug aber noch bearbeiten (der letzte Versuch ist keine 10 Minuten her). Bitte in ein paar Minuten noch einmal prüfen; ich frage auch von selbst nach.`,
        unklar: `PayPal ist gerade nicht erreichbar – der Stand der Zahlung ${id} ist weiter offen. Ich frage alle 10 Minuten von selbst nach.`,
        laeuft: `Die Zahlung ${id} wird gerade eingezogen – bitte gleich noch einmal prüfen.`,
        erledigt: `Die Zahlung ${id} ist schon geklärt.`,
      }[ergebnis];
      return send(res, 200, { ok: true, ergebnis, text });
    }
    // Vorschau des Setpreises (Admin → Startseite → Sets, auch ungespeichert): Positionen wie „Set in den Warenkorb“ (gleicher Entwurf
    // zusammengefasst, unverändert mit Galerie-ID) durch computeTotals mit genau diesem Set — dieselbe Rechnung wie die Kasse, mit den
    // Preisen und Aktionen von jetzt. → { einzeln, setpreis, ersparnis, aktion } bzw. { fehlt } (Entwürfe nicht freigegeben, < 2) bzw. { ungueltig }
    // (Preisregel unbrauchbar — Meldung wie beim Speichern; 200, denn die Vorschau läuft beim Tippen)
    if (req.method === 'POST' && p === '/api/admin/set-vorschau') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      const b = await readJson(req, 16 * 1024);
      let preis;
      try { preis = startseiteLib.setPreisAus(b.preis, 'Set'); } catch (err) { return send(res, 200, { ok: true, ungueltig: err.message.replace(/^Set: /, '') }); }
      const ids = (Array.isArray(b.eintraege) ? b.eintraege : []).map(galerieIdAus).filter(Boolean).slice(0, 4);
      const eintraege = ids.map((id) => galerie.find((e) => e.id === id));
      if (ids.length < 2) return send(res, 200, { ok: true, fehlt: 'Mindestens zwei Entwürfe wählen.' });
      const weg = ids.filter((id, i) => !galerieSichtbar(eintraege[i]));
      if (weg.length) return send(res, 200, { ok: true, fehlt: `Nicht (mehr) freigegeben: ${weg.join(', ')} – ohne diese Entwürfe gilt kein Setpreis.` });
      const items = [];
      for (const e of eintraege) {
        const it = items.find((x) => x.galerieId === e.id);
        if (it) { it.qty++; continue; }
        const cfg = designs[e.code].config;
        items.push({ product: cfg.product || 'vase', qty: 1, saucer: false, color: cfg.color || null, config: cfg, galerieId: e.id });
      }
      const t = computeTotals(items, null, { setListe: [{ id: 'vorschau', name: 'Vorschau', preis, eintraege: ids }] });
      // gedeckelt: fester Setpreis spart mehr als SET_PROZENT_MAX % — die Rechnung gibt nur so viel (Tippfehler-Bremse, pricing.js setAbzug)
      return send(res, 200, { ok: true, einzeln: t.subtotal, setpreis: Math.round((t.subtotal - t.setRabatt) * 100) / 100, ersparnis: t.setRabatt, aktion: t.aktion ? t.aktion.name : null,
        ...(preisRegel.setFestGedeckelt(preis, t.subtotal) ? { gedeckelt: preisRegel.SET_PROZENT_MAX } : {}) });
    }
    if (req.method === 'POST' && p === '/api/admin/settings') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      const patch = await readJson(req);
      // baseRev = Stand der Einstellungen, auf dem der Tab beruht (fehlt bei Tabs von vor diesem Update → wie bisher angenommen)
      const baseRev = patch.baseRev ?? undefined;
      if (baseRev !== undefined && !Number.isInteger(baseRev)) return send(res, 400, { ok: false, error: 'Ungültiger Stand (baseRev)' });
      const veraltet = () => baseRev !== undefined && baseRev !== settings.rev;
      if (veraltet()) return send(res, 409, { ok: false, code: 'stand', error: 'Inzwischen geändert – bitte neu laden', rev: settings.rev });
      // Rolle „admin“: Zugangsdaten bleiben dem Inhaber vorbehalten (Vorprüfung am rohen Patch; nach der Prüfung aller Felder noch einmal)
      const zugangRoh = isInhaber(req) ? '' : adminZugangImPatch(patch);
      if (zugangRoh) return send(res, 403, { ok: false, code: 'rolle', error: `${zugangRoh}: das darf nur der Inhaber – nichts gespeichert.` });
      // Admin-Passwort: Text mit 8–200 Zeichen (leer würde den Admin für alle öffnen, Nicht-Strings sperren aus) — gespeichert wird nur
      // der scrypt-Hash (übernommen erst, wenn der ganze Patch geprüft ist); danach gilt der Speicher-Cache nicht mehr
      let adminHashNeu = null;
      if (patch.adminKey !== undefined) {
        // Nur noch für Werkzeuge und Tabs von vor dem Update (Kopf x-admin-key mit dem Passwort = Haupt-Inhaber): ändert dessen Passwort.
        // Mit einer Admin-Sitzung ändert jeder sein eigenes Passwort unter „Mein Zugang“ (mit aktuellem Passwort oder Passkey)
        if (adminAnfragen.get(req)?.via !== 'kopf') return send(res, 400, { ok: false, error: 'Dein Passwort änderst du jetzt unter „Mein Zugang“ (mit dem aktuellen Passwort oder deinem Passkey).' });
        if (typeof patch.adminKey !== 'string' || patch.adminKey.trim().length < 8 || patch.adminKey.trim().length > 200) return send(res, 400, { ok: false, error: 'Admin-Passwort: 8 bis 200 Zeichen' });
        if (ADMIN_STANDARD_PW.includes(patch.adminKey.trim())) return send(res, 400, { ok: false, error: 'Admin-Passwort: Das ist ein früher veröffentlichtes Standard-Passwort – bitte ein eigenes wählen.' });
        adminHashNeu = await pwHash(patch.adminKey.trim());
      }
      if (patch.pricing !== undefined && (!patch.pricing || typeof patch.pricing !== 'object' || Array.isArray(patch.pricing))) {
        return send(res, 400, { ok: false, error: 'Preise: ungültiges Format' });
      }
      // Aktionen & Gutscheine vor jeder Änderung prüfen (400 mit Meldung, nichts wird übernommen)
      let aktionen;
      if (patch.aktionen !== undefined) {
        try { aktionen = sanitizeAktionen(patch.aktionen); } catch (err) { return send(res, err.httpCode || 400, { ok: false, error: err.message }); }
      }
      if (patch.coupons !== undefined && (!Array.isArray(patch.coupons) || patch.coupons.some((c) => !c || typeof c !== 'object' || Array.isArray(c)))) return send(res, 400, { ok: false, error: 'Gutscheine: Liste erwartet' });
      if (patch.couponsLoeschen !== undefined && !Array.isArray(patch.couponsLoeschen)) return send(res, 400, { ok: false, error: 'Gutscheine löschen: Liste erwartet' });
      // Produktschalter: Objekt { eierbecher, lampe: true|false } (ein mitgeschicktes vase wird ignoriert — Vasen sind immer an)
      if (patch.produkte !== undefined) {
        if (!patch.produkte || typeof patch.produkte !== 'object' || Array.isArray(patch.produkte)) return send(res, 400, { ok: false, error: 'Produkte: ungültiges Format' });
        for (const [k, v] of Object.entries(patch.produkte)) {
          if (k !== 'vase' && !PRODUKT_SCHALTER.includes(k)) return send(res, 400, { ok: false, error: `Produkte: unbekanntes Produkt „${k}“` });
          if (typeof v !== 'boolean') return send(res, 400, { ok: false, error: `Produkte: ${k} muss true oder false sein` });
        }
      }
      // Firma, Shop- und Rechtsangaben: nur bekannte Felder, geprüft und gekürzt; fehlende Felder behalten den alten Stand
      let company, shop, legal, invoicePrefix = { prefix: null }, creditPrefix = { prefix: null };
      // Preise, Farben, Gutscheine, Druckwerte, Mail, PayPal: geprüft (preiseAus, farbenAus … mailAus) — null = nicht im Patch
      let pricingNeu = null, colorsNeu = null, couponsNeu = null, printingNeu = null, mailNeu = null, paypalNeu = null, nextCreditNeu = null, startseiteNeu = null;
      for (const k of ['company', 'shop', 'legal']) {
        if (patch[k] !== undefined && (!patch[k] || typeof patch[k] !== 'object' || Array.isArray(patch[k]))) {
          return send(res, 400, { ok: false, error: `${{ company: 'Firma', shop: 'Shop-Angaben', legal: 'Rechtsangaben' }[k]}: ungültiges Format` });
        }
      }
      try {
        if (patch.company !== undefined) company = sanitizeCompany({ ...settings.company, ...patch.company });
        if (patch.shop?.stlDownload !== undefined && typeof patch.shop.stlDownload !== 'boolean') throw httpError(400, 'Shop-Angaben: Druckdatei-Download an oder aus (true/false)');
        if (patch.shop !== undefined) shop = sanitizeShop({ ...settings.shop, ...patch.shop });
        if (patch.legal !== undefined) legal = sanitizeLegal({ ...settings.legal, ...patch.legal });
        // Nummernkreise: nur echte Änderungen (siehe belegPraefixAusPatch) — ein veralteter Admin-Tab setzt nichts zurück
        if (patch.invoicePrefix !== undefined) invoicePrefix = belegPraefixAusPatch('invoicePrefix', patch.invoicePrefix, 'Rechnungspräfix');
        if (patch.creditPrefix !== undefined) creditPrefix = belegPraefixAusPatch('creditPrefix', patch.creditPrefix, 'Gutschriftpräfix');
        // Rechnungen und Gutschriften/Stornos brauchen getrennte Nummernkreise (sonst zwei Belege mit gleicher Nummernfolge)
        const reP = String(invoicePrefix.prefix || settings.invoicePrefix || '').toUpperCase(), gsP = String(creditPrefix.prefix || settings.creditPrefix || '').toUpperCase();
        if (reP && reP === gsP) throw httpError(400, 'Rechnungs- und Gutschrift-Präfix müssen sich unterscheiden (z. B. RE-2026- und GS-2026-)');
        if (patch.nextCredit !== undefined) {
          nextCreditNeu = Number(patch.nextCredit);
          if (!Number.isInteger(nextCreditNeu) || nextCreditNeu < 1) throw httpError(400, 'Nächste Gutschriftnummer: ganze Zahl ab 1');
        }
        if (patch.pricing !== undefined) pricingNeu = preiseAus(patch.pricing);
        if (patch.colors !== undefined) colorsNeu = farbenAus(patch.colors);
        if (patch.printing !== undefined) printingNeu = druckAus(patch.printing);
        if (patch.coupons !== undefined) {
          couponsNeu = gutscheineAus(mergeCoupons(settings.coupons, patch.coupons, patch.couponsLoeschen));
          // Empfehlungsprogramm: ein NEUER Gutschein-Code darf kein (auch früherer) Empfehlungscode sein — Vergleich ohne Groß/Klein, -, _
          // und Leerzeichen; bestehende Gutscheine werden nicht neu geprüft
          const bisher = new Set((settings.coupons || []).map((c) => empf.codeSchluessel(c?.code)));
          for (const c of couponsNeu) {
            if (bisher.has(empf.codeSchluessel(c.code)) || !codeVergeben(c.code, { gutscheine: false })) continue;
            throw httpError(400, `Gutschein „${c.code}“: den Code gibt es schon als Empfehlungscode – bitte einen anderen wählen.`);
          }
        }
        if (patch.mail !== undefined) {
          // Passwort-Maske — leer = gespeichertes behalten, null = löschen; dann den zusammengeführten Stand prüfen
          const pm = objAus(patch.mail, 'E-Mail'), prev = settings.mail || {};
          const next = { ...DEFAULT_SETTINGS.mail, ...prev };
          for (const k of MAIL_KEYS) if (pm[k] !== undefined) next[k] = pm[k];
          // Ein leeres Feld behält das gespeicherte Passwort nur für denselben Zugang (Host/Port/Benutzer, nicht auf
          // „unverschlüsselt“ heruntergestellt) — sonst ginge es an einen anderen Server (lib/mailer.js keepStoredPass)
          const mp = keepStoredPass(prev, next, pm.pass);
          if (mp.error) throw httpError(400, mp.error);
          next.pass = mp.pass;
          mailNeu = mailSettings(mailAus(next));
        }
        if (patch.paypal !== undefined) {
          // Secret-Maske wie beim SMTP-Passwort — leer = gespeichertes behalten, null = löschen
          const pp = objAus(patch.paypal, 'PayPal'), prev = settings.paypal || {};
          const next = { ...DEFAULT_SETTINGS.paypal, ...prev };
          for (const k of ['enabled', 'sandbox', 'clientId']) if (pp[k] !== undefined) next[k] = pp[k];
          if (pp.secret === null) next.secret = '';
          else if (String(pp.secret ?? '')) next.secret = String(pp.secret);
          paypalNeu = paypalAus(next);
        }
        // Desktop-Startseite (lib/startseite.js): nur die enthaltenen Teile, jeder ganz geprüft — beide Rollen (Inhalte, keine Zugangsdaten)
        if (patch.startseite !== undefined) {
          startseiteNeu = startseiteLib.startseiteAus(patch.startseite, settings.startseite, {
            galerieIdGibts: (id) => galerie.some((e) => e.id === id),
            // „Kauf geprüft“ nur mit einer abgeschlossenen Bestellung (Rechnung bzw. /complete) — eine nie abgeschlossene Kasse ist kein Kauf
            // (und wird nach 14 Tagen aufgeräumt); unlesbar → nicht geprüft
            bestellungGibts: (nr) => {
              if (!ORDER_ID_RE.test(nr)) return false;
              try { const o = JSON.parse(readFileSync(path.join(ORDERS, nr, 'order.json'), 'utf8')); return !!(o && o.orderId === nr && (o.completedAt || o.invoiceNo)); } catch { return false; }
            },
          });
        }
      } catch (err) { return send(res, err.httpCode || 400, { ok: false, error: err.message }); }
      // Wartungsmodus: { aktiv, kennwort? } — Kennwort nur als Hash speichern; neues Kennwort = alle Freigaben ungültig
      let wartungNeu = null;
      if (patch.wartung !== undefined) {
        const w = patch.wartung;
        if (!w || typeof w !== 'object' || Array.isArray(w)) return send(res, 400, { ok: false, error: 'Wartungsmodus: ungültiges Format' });
        const neu = { ...DEFAULT_SETTINGS.wartung, ...(settings.wartung || {}) };
        if (w.kennwort !== undefined && w.kennwort !== '') {
          if (typeof w.kennwort !== 'string' || w.kennwort.trim().length < 6 || w.kennwort.length > 100) return send(res, 400, { ok: false, error: 'Zugangskennwort: 6 bis 100 Zeichen' });
          neu.hash = wartungHash(w.kennwort.trim());
          neu.secret = crypto.randomBytes(32).toString('base64url');
        }
        if (w.aktiv !== undefined) neu.aktiv = !!w.aktiv;
        if (neu.aktiv && !neu.hash) return send(res, 400, { ok: false, error: 'Wartungsmodus: bitte zuerst ein Zugangskennwort setzen' });
        wartungNeu = neu;
      }
      // Rolle „admin“: keine Zugangsdaten (SMTP-Zugang und öffentliche Shop-Adresse, PayPal-Zugang, Wartungs-Kennwort), keine Bankverbindung
      // und keine Absender-/Meldeadressen — unveränderte Werte gehen durch (die Oberfläche schickt alle Felder mit), jede Änderung daran
      // → 403, nichts wird übernommen
      if (!isInhaber(req)) {
        const zugang = adminZugangsdatenGeaendert({ mailNeu, paypalNeu, wartungNeu, companyNeu: company });
        if (zugang) return send(res, 403, { ok: false, code: 'rolle', error: `${zugang}: das darf nur der Inhaber – nichts gespeichert.` });
      } else {
        // Inhaber: Zugangsdaten, Bankverbindung und Meldeadressen nur mit frischer Sitzung (wie Passkeys und Einladungen) — ein altes,
        // gestohlenes Token kann so weder die öffentliche Adresse (Ziel künftiger Einladungs- und Reset-Links) noch den SMTP-Zugang, das
        // Konto für Vorkasse-Überweisungen oder die Admin-Kopien umbiegen; die Oberfläche fragt dann nach
        const zugang = adminZugangsdatenGeaendert({ mailNeu, paypalNeu, wartungNeu, companyNeu: company });
        if (zugang && !adminFrisch(req)) {
          const a = adminVon(req);
          return send(res, 403, { ok: false, code: 'bestaetigen', error: `${zugang}: Bitte kurz bestätigen, dass du es bist (Passwort oder Passkey) – nichts gespeichert.`, hatPasswort: !!a?.pwHash, passkeys: a?.passkeys?.length || 0 });
        }
      }
      // Noch einmal unmittelbar vor der Übernahme (zwischendurch lief die Passwort-Prüfung): ein gleichzeitig gespeicherter Tab gewinnt
      if (veraltet()) return send(res, 409, { ok: false, code: 'stand', error: 'Inzwischen geändert – bitte neu laden', rev: settings.rev });
      // Bankverbindung und Meldeadressen vor der Übernahme merken — geändert → Hinweis an die Inhaber und die bisherige Admin-Adresse
      const zielVorher = { company: { ...(settings.company || {}) }, mail: mailSettings(settings.mail), empfaenger: adminEmpfaenger() };
      // Ab hier nur noch Übernahme geprüfter Werte (Gutscheine: mergeCoupons + gutscheineAus)
      if (pricingNeu) settings.pricing = pricingNeu;
      if (colorsNeu) settings.colors = colorsNeu;
      if (printingNeu) settings.printing = printingNeu;
      if (couponsNeu) settings.coupons = couponsNeu;
      if (company) settings.company = company;
      if (shop) settings.shop = shop;
      if (legal) settings.legal = legal;
      if (startseiteNeu) settings.startseite = startseiteNeu;
      // Rechnungs-Nummernkreis: Präfix als Text (≤ 20 Zeichen) — der Jahreswechsel passiert automatisch beim nächsten Beleg;
      // der Zähler läuft weiter (nextBelegNr überspringt ohnehin jede schon vergebene Nummer)
      if (invoicePrefix.prefix) settings.invoicePrefix = invoicePrefix.prefix;
      if (aktionen) settings.aktionen = aktionen;
      // Produktschalter übernehmen (fehlende Schlüssel behalten den alten Stand)
      if (patch.produkte !== undefined) settings.produkte = sanitizeProdukte({ ...settings.produkte, ...patch.produkte });
      // Gutscheine: nur Objekte; mitAktion als echter Boolean (fehlt → false = nicht mit Aktion kombinierbar)
      settings.coupons = settings.coupons.filter((c) => c && typeof c === 'object');
      for (const c of settings.coupons) c.mitAktion = !!c.mitAktion;
      // Gutschrift-Nummernkreis: Präfix als Text (≤ 20 Zeichen), nächste Nummer als ganze Zahl ≥ 1
      if (creditPrefix.prefix) settings.creditPrefix = creditPrefix.prefix;
      if (nextCreditNeu) settings.nextCredit = nextCreditNeu;
      if (wartungNeu) settings.wartung = wartungNeu;
      if (adminHashNeu) {
        // Passwort des Haupt-Inhabers (Kopf x-admin-key) — seine Sitzungen enden, settings.adminKeyHash folgt (adminHashSpiegeln)
        const haupt = adminVon(req);
        haupt.pwHash = adminHashNeu;
        adminSitzungenBeenden(haupt.id);
        adminHashSpiegeln();
        adminCache.clear();
        adminStandardPw = false;
        saveAdmins().catch(speicherFehler('admins.json'));
        console.log(`🔐 Admin: Passwort des Inhabers „${haupt.name}“ über die Einstellungen geändert`);
      }
      if (patch.paypal && typeof patch.paypal === 'object') {
        settings.paypal = paypalNeu;   // geprüft oben (paypalAus, Secret-Maske angewendet)
      }
      settings.printing = { ...DEFAULT_SETTINGS.printing, ...(settings.printing || {}) };
      // E-Mail: nur bekannte Felder (geprüft in mailAus); ohne Patch bleibt der gespeicherte Stand
      if (mailNeu) settings.mail = mailNeu;
      else settings.mail = { ...DEFAULT_SETTINGS.mail, ...(settings.mail || {}) };
      settings.rev = (settings.rev || 0) + 1;
      await saveSettings();
      // Protokoll: wer welche Bereiche gespeichert hat (ohne Werte)
      const bereiche = Object.keys(patch).filter((k) => /^[A-Za-z]{1,30}$/.test(k) && !['baseRev', 'adminKey'].includes(k)).slice(0, 30);
      console.log(`⚙️  Einstellungen gespeichert von ${adminName(req)} (Stand ${settings.rev}${bereiche.length ? `: ${bereiche.join(', ')}` : ''})`);
      zielAenderungMelden(zielVorher, adminVon(req)).catch((err) => console.error('Hinweis „Bankverbindung/Mail-Adressen geändert“ nicht eingereiht:', err?.message || err));
      // Wartungsmodus gerade eingeschaltet oder neues Kennwort: der Admin sperrt sich nicht selbst aus — Freigabe-Cookie gleich mit
      if (wartungNeu && wartungAktiv()) res.setHeader('Set-Cookie', wartungCookie(req));
      // Preise, Farbaufpreise oder Aktionen geändert → Momentaufnahme für den 30-Tage-Tiefstpreis (§ 11 PAngV)
      await notePreisHistorie().catch((err) => console.error('Preis-Historie konnte nicht gespeichert werden:', err?.message || err));
      // hinweis: nicht übernommene Angaben (z. B. Präfix aus einem Tab von vor dem Jahreswechsel) — der Admin zeigt ihn an
      const hinweis = [invoicePrefix.hinweis, creditPrefix.hinweis].filter(Boolean).join(' ');
      // coupons: gespeicherter Stand (inkl. Guthaben-Codes, die der Tab noch nicht kannte) — der Admin übernimmt ihn;
      // settings/rev: gespeicherter, geprüfter Stand (z. B. ein negativer Aufpreis als 0) — der Admin füllt die Felder daraus neu
      return send(res, 200, { ok: true, coupons: settings.coupons, couponRest: guthabenRest(), rev: settings.rev, settings: adminSettingsView(), ...(hinweis ? { hinweis } : {}) });
    }
    if (req.method === 'POST' && p === '/api/admin/order-update') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      const body = await readJson(req);
      const { orderId, status, paymentStatus, trackingNo, carrier, adminNote, note } = body;
      if (!orderIdOk(orderId)) return send(res, 400, { ok: false, error: 'Ungültige Bestellnummer' });
      if (status !== undefined && !STATUSES.includes(status)) return send(res, 400, { ok: false, error: 'Ungültiger Status' });
      if (paymentStatus !== undefined && !['offen', 'bezahlt'].includes(paymentStatus)) return send(res, 400, { ok: false, error: 'Ungültiger Zahlungsstatus' });
      if (carrier !== undefined && !CARRIERS.includes(carrier)) return send(res, 400, { ok: false, error: 'Unbekannter Versender' });
      if (standUngueltig(body.stand)) return send(res, 400, { ok: false, error: 'Ungültiger Stand' });
      let order, prevStatus;
      const release = await lockOrder(orderId);
      try {
        try { order = await readOrder(orderId); } catch { return send(res, 404, { ok: false, error: 'Bestellung unbekannt' }); }
        prevStatus = order.status;
        // Veralteter Tab: Stand weicht ab bzw. der Statuswechsel ginge rückwärts → 409 mit dem aktuellen Stand (der Admin lädt ihn)
        if (!standPasst(order, body.stand)) return send(res, 409, { ok: false, code: 'stand', error: 'Inzwischen geändert – bitte neu laden', order });
        const wechselFehler = status !== undefined ? statusWechselFehler(order, status, { zahlungOffen: paymentStatus === 'offen' }) : null;
        if (wechselFehler) return send(res, 409, { ok: false, code: 'status', error: wechselFehler, order });
        // Storno aufheben nur ohne Stornorechnung und mit noch verfügbarem Guthaben (stornoAufhebenSperre)
        if (status !== undefined && status !== 'storniert' && order.status === 'storniert') {
          const sperre = stornoAufhebenSperre(order);
          if (sperre) return send(res, 409, { ok: false, code: 'storno', error: sperre });
        }
        // Nie abgeschlossene Kasse: „bezahlt“ buchte eine Bestellung ohne Rechnung (Druckwarteschlange, Mail „dein Druck startet“)
        const offenSperre = kasseOffenSperre(order, status, paymentStatus);
        if (offenSperre) return send(res, 409, { ok: false, code: 'kasse-offen', error: offenSperre });
        // Status „Bezahlt“ mit offener Zahlung wäre widersprüchlich (Druckwarteschlange, Rechnung, Mails) — erst den Status ändern
        if (paymentStatus === 'offen' && (status ?? order.status) === 'bezahlt') {
          return send(res, 400, { ok: false, error: 'Status „Bezahlt“ und Zahlung „offen“ passen nicht zusammen – bitte die Bestellung dafür zurück auf „Neu“ setzen.' });
        }
        const now = new Date().toISOString();
        // „Zahlung verbuchen“ schickt paymentStatus UND status 'bezahlt' — dann nur ein Historieneintrag (über setOrderStatus)
        const paidViaStatus = status === 'bezahlt' && order.status !== 'bezahlt';
        if (paymentStatus !== undefined && paymentStatus !== order.paymentStatus) {
          order.paymentStatus = paymentStatus;
          if (paymentStatus === 'bezahlt') {
            order.paidAt = now;
            if (!paidViaStatus) addHistory(order, order.status, note || 'Zahlung eingegangen', 'admin');
          } else {
            order.paidAt = null;
            delete order.mailsSent.bezahlt;   // Fehlklick zurückgenommen → die echte Bezahlt-Mail darf später noch raus
            addHistory(order, order.status, note || 'Zahlung auf „offen“ zurückgesetzt', 'admin');
          }
        }
        if (carrier !== undefined) order.carrier = carrier;
        const trackingChanged = trackingNo !== undefined && String(trackingNo).trim() !== (order.trackingNo || '');
        if (trackingNo !== undefined) order.trackingNo = String(trackingNo).trim().slice(0, 80);
        if (adminNote !== undefined) order.adminNote = String(adminNote).slice(0, 2000);
        if (status !== undefined) {
          const shipNote = status === 'versendet' && order.trackingNo
            ? `Versendet${order.carrier ? ' mit ' + CARRIER_LABELS[order.carrier] : ''} · ${order.trackingNo}` : null;
          const payNote = paidViaStatus && paymentStatus === 'bezahlt' ? 'Zahlung eingegangen' : null;
          setOrderStatus(order, status, note || shipNote || payNote, 'admin');
          if (order.status === 'storniert') await stornoBeleg(order, { nachholen: prevStatus === 'storniert' });
        } else if (trackingChanged && order.trackingNo) {
          addHistory(order, order.status, `Sendungsnummer hinterlegt${order.carrier ? ' (' + CARRIER_LABELS[order.carrier] + ')' : ''}: ${order.trackingNo}`, 'admin');
        }
        await writeOrder(order);
      } finally { release(); }
      send(res, 200, { ok: true, order });
      if (order.status !== prevStatus) await runHook('statusChanged', order, prevStatus, { notify: body.notify !== false });
      return;
    }
    // Druckstatus je Position — mit Automatik für den Bestellstatus (im-druck / gedruckt)
    if (req.method === 'POST' && p === '/api/admin/line-print') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      const { orderId, idx, status, note, vorher } = await readJson(req);
      if (!orderIdOk(orderId)) return send(res, 400, { ok: false, error: 'Ungültige Bestellnummer' });
      if (!PRINT_STATES.includes(status)) return send(res, 400, { ok: false, error: 'Ungültiger Druckstatus' });
      if (vorher !== undefined && !PRINT_STATES.includes(vorher)) return send(res, 400, { ok: false, error: 'Ungültiger Druckstatus (vorher)' });
      let order, prevStatus, wasPrinted;
      const release = await lockOrder(orderId);
      try {
        try { order = await readOrder(orderId); } catch { return send(res, 404, { ok: false, error: 'Bestellung unbekannt' }); }
        const i = parseInt(idx, 10);
        if (!(i >= 0 && i < order.lines.length)) return send(res, 400, { ok: false, error: 'Ungültige Position' });
        const line = order.lines[i];
        const prev = line.print || { status: 'offen' };
        // vorher = Druckstatus der Position, wie ihn der Tab zeigt — ein veralteter Tab setzt eine fertige Position nicht zurück in den Druck
        if (vorher !== undefined && (prev.status || 'offen') !== vorher) return send(res, 409, { ok: false, code: 'stand', error: 'Inzwischen geändert – bitte neu laden', order });
        // Tab von vor dem Update (ohne vorher): kein Nachdruck aus „Gedruckt“ — der stufte die Bestellung auf „Im Druck“ zurück
        if (vorher === undefined && order.status === 'gedruckt' && status !== 'fertig') return send(res, 409, { ok: false, code: 'status', error: 'Die Bestellung steht inzwischen auf „Gedruckt“ – bitte neu laden.', order });
        const now = new Date().toISOString();
        const print = { status };
        if (status === 'druckt') { print.startedAt = prev.status === 'druckt' && prev.startedAt ? prev.startedAt : now; }
        if (status === 'fertig') { print.startedAt = prev.startedAt || now; print.doneAt = now; }
        if (note !== undefined) print.note = String(note).slice(0, 300);
        else if (prev.note) print.note = prev.note;
        line.print = print;
        const label = `Position ${i + 1} (${line.qty}× ${produktName(line)})`;
        addHistory(order, order.status, { offen: `${label}: Druck zurückgesetzt`, druckt: `${label}: Druck gestartet`, fertig: `${label}: gedruckt` }[status], 'admin');
        prevStatus = order.status;
        wasPrinted = order.status === 'gedruckt';   // Nachdruck: aus „gedruckt“ zurück nach „im Druck“
        const allDone = () => order.lines.every((l) => l.print?.status === 'fertig');
        // Nie abgeschlossene Kasse (z. B. per PayPal bezahlt, Upload abgebrochen): keine Rechnung, kein Vertrag — der Druckstatus der
        // Position wird vermerkt, der Bestellstatus bleibt (kein „Im Druck“/„Gedruckt“, keine Kundenmail; wie order-update → 409)
        const automatik = !kasseNieAbgeschlossen(order);
        if (automatik && status === 'druckt' && (orderIsPaid(order) || wasPrinted)) {
          setOrderStatus(order, 'im-druck', wasPrinted ? 'Automatisch: Nachdruck gestartet' : 'Automatisch: erster Druck gestartet', 'system');
        } else if (automatik && status === 'fertig' && allDone() && (orderIsPaid(order) || order.status === 'im-druck')) {
          setOrderStatus(order, 'gedruckt', 'Automatisch: alle Positionen gedruckt', 'system');
        } else if (automatik && status === 'offen' && wasPrinted && !allDone()) {
          setOrderStatus(order, 'im-druck', 'Automatisch: Position zurückgesetzt (Nachdruck)', 'system');
        }
        await writeOrder(order);
      } finally { release(); }
      send(res, 200, { ok: true, order });
      // Rückstufung gedruckt → im-druck ohne Kundenmail (sonst käme nach „Fertig gedruckt“ noch „Im Druck“)
      if (order.status !== prevStatus) await runHook('statusChanged', order, prevStatus, { notify: !wasPrinted, auto: true });
      return;
    }
    // Reklamation: anlegen | eingegangen | erledigen | ablehnen | zuruecknehmen — Antwort { ok, order } wie order-update
    if (req.method === 'POST' && p === '/api/admin/reklamation') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      let body; try { body = jsonAusAnfrage(await readBody(req, 64 * 1024)); } catch { body = null; }
      if (!body || typeof body !== 'object') return send(res, 400, { ok: false, error: 'Ungültige Anfrage' });
      const { orderId, action } = body;
      if (!orderIdOk(orderId)) return send(res, 400, { ok: false, error: 'Ungültige Bestellnummer' });
      if (!REKLA_ACTIONS.includes(action)) return send(res, 400, { ok: false, error: 'Unbekannte Aktion (anlegen | eingegangen | erledigen | ablehnen | zuruecknehmen)' });
      const bad = (msg) => send(res, 400, { ok: false, error: msg });
      const grund = clipText(body.grund, 500);
      const note = clipText(body.note, 500);
      const iban = body.iban === undefined ? undefined : cleanIban(body.iban);
      if (iban === null) return bad('IBAN ungültig – nur Buchstaben und Ziffern (Leerzeichen erlaubt), 15–34 Zeichen, beginnt mit Länderkennung');
      let order, phase = null, info = '', coupon = null;
      const release = await lockOrder(orderId);
      try {
        try { order = await readOrder(orderId); } catch { return send(res, 404, { ok: false, error: 'Bestellung unbekannt' }); }
        const r = order.reklamation;
        const now = new Date().toISOString();
        const clearReklaMails = () => { for (const k of Object.keys(order.mailsSent)) if (k.startsWith('reklamation:')) delete order.mailsSent[k]; };
        switch (action) {
          case 'anlegen': {
            // Eine zweite Reklamation nur nach Ablehnung oder erledigtem Nachdruck — erledigte Erstattungen bleiben stehen (kein doppeltes Geld)
            if (r && !(r.status === 'abgelehnt' || (r.status === 'erledigt' && r.art === 'nachdruck'))) {
              return bad(`Zu dieser Bestellung gibt es bereits eine Reklamation (${REKLA_STATUS[r.status] || r.status}) – erst erledigen, ablehnen oder zurücknehmen`);
            }
            const art = String(body.art || '');
            if (!REKLA_ART[art]) return bad('Unbekannte Art (nachdruck | gutschein | ueberweisung | paypal)');
            if (!grund) return bad('Bitte einen Grund angeben');
            // Nach einem Storno ist die Rechnung aufgehoben (Stornorechnung) — weder Nachdruck noch Geld für eine stornierte Bestellung
            if (order.status === 'storniert' || order.storno?.nr) return bad('Die Bestellung ist storniert – eine Reklamation ist nicht mehr möglich (die Stornorechnung hebt die Rechnung schon auf).');
            if (art === 'paypal' && !(order.payment === 'paypal' && order.paypalOrderId)) return bad('Erstattung per PayPal geht nur bei Bestellungen, die per PayPal bezahlt wurden');
            // Gutschrift/Erstattung nur zu einer Rechnung und höchstens bis zum bezahlten Betrag (inkl. Guthaben-Anteil) minus frühere Gutschriften
            if (art !== 'nachdruck' && !order.invoiceNo) return bad('Gutschrift/Erstattung geht nur zu einer ausgestellten Rechnung – diese Kasse wurde nie abgeschlossen. Bitte stattdessen stornieren.');
            const max = art === 'nachdruck' ? 0 : reklaMax(order, art);
            if (art !== 'nachdruck' && max <= 0) return bad('Für diese Bestellung ist nichts bezahlt, das sich erstatten ließe – eine Gutschrift/Erstattung gibt es erst nach Zahlungseingang.');
            let betrag = art === 'nachdruck' ? euro(order.total) : max;   // Nachdruck: Betrag nur informativ (wie bisher die Bestellsumme)
            if (art !== 'nachdruck' && body.betrag !== undefined && body.betrag !== null && body.betrag !== '') {
              const n = Number(body.betrag);
              if (!Number.isFinite(n) || n < 0.01 || n > max + 1e-9) return bad(`Betrag muss zwischen 0,01 € und ${money(max)} (bezahlter Betrag${stornoBetraege(order).gutschrift ? ' abzüglich früherer Gutschriften' : ''}) liegen`);
              betrag = Math.round(n * 100) / 100;
            }
            const ruecksendung = !!body.ruecksendung;
            order.reklamation = { status: ruecksendung ? 'ruecksendung' : 'offen', art, grund, betrag, ruecksendung, createdAt: now, updatedAt: now };
            if (art === 'ueberweisung' && iban) order.reklamation.iban = iban;
            clearReklaMails();   // neue Reklamation = neuer Mailzyklus
            addHistory(order, order.status, `Reklamation angelegt – ${REKLA_ART[art]}${art !== 'nachdruck' ? ` über ${money(betrag)}` : ''}${ruecksendung ? ', Rücksendung erwartet' : ''}: ${grund}`, 'admin');
            if (art === 'nachdruck') {
              // Alle Positionen zurück in die Druckwarteschlange; Bestellstatus wieder „bezahlt“ (bzw. „neu“ bei offener Zahlung)
              for (const l of order.lines) l.print = { status: 'offen', ...(l.print?.note ? { note: l.print.note } : {}) };
              const target = order.paymentStatus === 'bezahlt' ? 'bezahlt' : 'neu';
              if (!setOrderStatus(order, target, `Nachdruck wegen Reklamation: ${grund}`, 'admin')) addHistory(order, order.status, `Nachdruck wegen Reklamation: ${grund}`, 'admin');
            }
            phase = 'angelegt';
            break;
          }
          case 'eingegangen': {
            if (!r) return bad('Keine Reklamation zu dieser Bestellung');
            if (!['offen', 'ruecksendung'].includes(r.status)) return bad(`„Ware eingegangen“ ist im Status „${REKLA_STATUS[r.status] || r.status}“ nicht möglich`);
            r.status = 'eingegangen'; r.updatedAt = now;
            if (note) r.note = note;
            addHistory(order, order.status, `Rücksendung eingegangen${note ? ': ' + note : ''}`, 'admin');
            phase = 'eingegangen';
            break;
          }
          case 'erledigen': {
            if (!r) return bad('Keine Reklamation zu dieser Bestellung');
            if (r.status === 'erledigt') { info = 'Reklamation war bereits erledigt – nichts geändert'; break; }   // idempotent: keine zweite Gutschrift/Mail
            if (!REKLA_OPEN.includes(r.status)) return bad(`Erledigen ist im Status „${REKLA_STATUS[r.status] || r.status}“ nicht möglich`);
            if (r.art === 'ueberweisung' && iban) r.iban = iban;
            if (r.art === 'ueberweisung' && !r.iban) return bad('Für die Erstattung per Überweisung fehlt die IBAN des Kunden');
            // Inzwischen storniert, nie abgeschlossen oder Zahlung zurückgesetzt: keine Gutschrift über den bezahlten Betrag hinaus
            if (r.art !== 'nachdruck') {
              if (order.status === 'storniert' || order.storno?.nr) return bad('Die Bestellung wurde inzwischen storniert – die Stornorechnung hebt die Rechnung schon auf. Bitte die Reklamation ablehnen oder zurücknehmen.');
              if (!order.invoiceNo) return bad('Gutschrift/Erstattung geht nur zu einer ausgestellten Rechnung – bitte die Reklamation zurücknehmen und die Bestellung stornieren.');
              if (!r.refundId && euro(r.betrag) > reklaMax(order, r.art) + 1e-9) return bad(`Der Betrag ${money(euro(r.betrag))} ist höher als der bezahlte Betrag (${money(reklaMax(order, r.art))}) – bitte die Reklamation zurücknehmen und neu anlegen.`);
            }
            if (note) r.note = note;
            if (r.art === 'paypal' && !r.refundId) {
              try {
                const ref = await paypalRefund(order, r.betrag);
                r.refundId = ref.id; r.updatedAt = now;
                await writeOrder(order);   // Geld ist raus → sofort festhalten, auch wenn ein späterer Schritt scheitert
              } catch (err) {
                console.error(`PayPal-Erstattung ${orderId} fehlgeschlagen:`, err?.message || err);
                return bad(`PayPal-Erstattung nicht möglich: ${err?.message || err}`);
              }
            }
            if (r.art !== 'nachdruck') {
              if (r.art === 'gutschein' && !r.gutscheinCode) r.gutscheinCode = newCouponCode();
              if (!r.gutschriftNo) {
                // Nummer erst an der Bestellung speichern, dann Gutschein und gutschrift.html — Beleg und Bestellung tragen dieselbe Nummer
                steuerDerRechnung(order);
                r.gutschriftNo = nextBelegNr('creditPrefix', 'nextCredit', DEFAULT_SETTINGS.creditPrefix);
                try { await writeOrder(order); } catch (err) {
                  belegNrFreigeben('creditPrefix', 'nextCredit', r.gutschriftNo, `Gutschrift zu ${orderId}: Bestellung nicht speicherbar (${err?.message || err})`);
                  throw err;
                }
              }
              if (r.art === 'gutschein' && !settings.coupons.some((c) => String(c?.code || '').toUpperCase() === r.gutscheinCode)) {
                // Guthaben: Restwert bleibt für spätere Bestellungen, gilt auch während einer Aktion (es ist Geld der Kundschaft)
                settings.coupons.push({ code: r.gutscheinCode, type: 'fixed', value: r.betrag, minOrder: 0, active: true, mitAktion: true, guthaben: true, note: `Gutschrift ${r.gutschriftNo} zu ${orderId}` });
              }
              if (r.art === 'gutschein') coupon = couponByCode(r.gutscheinCode);   // der Admin übernimmt ihn in seine Gutschein-Liste
              await saveSettings();
            }
            r.status = 'erledigt'; r.updatedAt = now; r.resolvedAt = now;
            // Ausgestellte Gutschrift nie überschreiben (GoBD) — liegt schon eine vor, bleibt sie stehen
            const creditFile = path.join(ORDERS, orderId, 'gutschrift.html');
            if (r.gutschriftNo && !existsSync(creditFile)) await writeFileAtomic(creditFile, creditNoteHTML(order));
            else if (r.gutschriftNo) console.warn(`⚠️  ${orderId}: gutschrift.html existiert bereits – ${r.gutschriftNo} nicht als Datei geschrieben`);
            const detail = { gutschein: `Gutschein ${r.gutscheinCode}`, ueberweisung: `Überweisung ${maskIban(r.iban)}`, paypal: `PayPal-Referenz ${r.refundId || '—'}`, nachdruck: 'Nachdruck' }[r.art];
            addHistory(order, order.status, `Reklamation erledigt – ${REKLA_ART[r.art]}${r.gutschriftNo ? `, Gutschrift ${r.gutschriftNo} über ${money(r.betrag)}` : ''} (${detail})${note ? ': ' + note : ''}`, 'admin');
            phase = 'erledigt';
            break;
          }
          case 'ablehnen': {
            if (!r) return bad('Keine Reklamation zu dieser Bestellung');
            if (!REKLA_OPEN.includes(r.status)) return bad(`Ablehnen ist im Status „${REKLA_STATUS[r.status] || r.status}“ nicht möglich`);
            if (!grund) return bad('Bitte eine Begründung für die Ablehnung angeben');
            r.status = 'abgelehnt'; r.note = grund; r.updatedAt = now; r.resolvedAt = now;
            addHistory(order, order.status, `Reklamation abgelehnt: ${grund}`, 'admin');
            phase = 'abgelehnt';
            break;
          }
          case 'zuruecknehmen': {
            if (!r) return bad('Keine Reklamation zu dieser Bestellung');
            if (!['offen', 'ruecksendung'].includes(r.status)) return bad(`Zurücknehmen geht nur, solange die Reklamation „${REKLA_STATUS.offen}“ oder „${REKLA_STATUS.ruecksendung}“ ist`);
            order.reklamation = null;
            clearReklaMails();
            addHistory(order, order.status, `Reklamation zurückgenommen (${REKLA_ART[r.art] || r.art})`, 'admin');
            break;
          }
        }
        await writeOrder(order);
      } finally { release(); }
      send(res, 200, { ok: true, order, ...(info ? { info } : {}), ...(coupon ? { coupon, couponRest: couponRest(coupon) } : {}) });
      if (phase) await runHook('reklamation', order, phase, { notify: body.notify !== false });
      return;
    }
    // Widerrufe (Admin): Liste neueste zuerst · Status offen/erledigt mit Notiz
    if (req.method === 'GET' && p === '/api/admin/widerrufe') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      const list = await withWiderrufe((l) => ({ result: l.slice() }));
      return send(res, 200, { ok: true, widerrufe: list.sort((a, b) => String(b.at || '').localeCompare(String(a.at || ''))) });
    }
    if (req.method === 'POST' && p === '/api/admin/widerruf-status') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      let body; try { body = jsonAusAnfrage(await readBody(req, 16 * 1024)); } catch { body = null; }
      const ref = String(body?.ref || '').trim().toUpperCase();
      if (!WIDERRUF_REF_RE.test(ref)) return send(res, 400, { ok: false, error: 'Ungültige Referenz' });
      if (!WIDERRUF_STATUS.includes(body.status)) return send(res, 400, { ok: false, error: 'Status muss „offen“ oder „erledigt“ sein' });
      const notiz = body.notiz === undefined ? undefined : clipText(body.notiz, 1000);
      const found = await withWiderrufe((list) => {
        const w = list.find((x) => x.ref === ref);
        if (!w) return { result: null };
        const prev = w.status;
        w.status = body.status;
        if (notiz !== undefined) w.notiz = notiz;
        return { changed: true, result: { orderId: w.orderId, orderMatched: !!w.orderMatched, prev } };
      });
      if (!found) return send(res, 404, { ok: false, error: 'Widerruf unbekannt' });
      // Statuswechsel auch in der Historie der zugeordneten Bestellung festhalten
      if (found.orderMatched && found.prev !== body.status && ORDER_ID_RE.test(found.orderId)) {
        const release = await lockOrder(found.orderId);
        try {
          const o = await readOrder(found.orderId);
          addHistory(o, o.status, `Widerruf ${ref}: ${body.status === 'erledigt' ? 'als erledigt markiert' : 'wieder offen'}`, 'admin');
          await writeOrder(o);
        } catch (err) { console.error(`Widerruf ${ref}: Historie in ${found.orderId} fehlgeschlagen:`, err?.message || err); }
        finally { release(); }
      }
      return send(res, 200, { ok: true });
    }
    // Anfragen (Admin): Liste neueste zuerst · erledigt/offen · löschen
    if (req.method === 'GET' && p === '/api/admin/anfragen') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      const list = await withAnfragen((l) => ({ result: l.slice() }));
      return send(res, 200, { ok: true, anfragen: list.sort((a, b) => String(b.at || '').localeCompare(String(a.at || ''))) });
    }
    if (req.method === 'POST' && (p === '/api/admin/anfrage-status' || p === '/api/admin/anfrage-loeschen')) {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      const body = await readJson(req, 16 * 1024);
      const id = String(body.id || '').trim().toUpperCase();
      if (!ANFRAGE_ID_RE.test(id)) return send(res, 400, { ok: false, error: 'Ungültige Kennung' });
      const loeschen = p === '/api/admin/anfrage-loeschen';
      if (!loeschen && !ANFRAGE_STATUS.includes(body.status)) return send(res, 400, { ok: false, error: 'Status muss „offen“ oder „erledigt“ sein' });
      const found = await withAnfragen((list) => {
        const i = list.findIndex((x) => x.id === id);
        if (i < 0) return { result: false };
        if (loeschen) list.splice(i, 1);
        else { list[i].status = body.status; list[i].erledigtAt = body.status === 'erledigt' ? new Date().toISOString() : null; }
        return { changed: true, result: true };
      });
      if (!found) return send(res, 404, { ok: false, error: 'Anfrage unbekannt' });
      return send(res, 200, { ok: true });
    }
    if (p === '/api/admin/users') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      // empfehlung: Kurzfassung für Admin → Kunden (Knopf „Freischalten“ bzw. Badge „Partner“) — Details unter „Empfehlungen“
      const empfKurz = (e) => (e && typeof e === 'object' ? { aktiv: e.aktiv === true, gesperrt: e.gesperrt === true, partner: e.aktiv === true && !!e.partner, zustimmung: !!e.zustimmungAt,
        beendetAt: e.beendetAt || null, partnerBeendet: e.partnerBeendet && typeof e.partnerBeendet === 'object' ? e.partnerBeendet : null } : null);
      return send(res, 200, { ok: true, users: users.map((u) => ({ id: u.id, name: u.name, email: u.email, createdAt: u.createdAt, address: u.address || null, emailVerifiedAt: u.emailVerifiedAt || null, empfehlung: empfKurz(u.empfehlung) })) });
    }
    // Kundenkonto (Admin): Datenauskunft als JSON (Art. 15 DSGVO) bzw. löschen (Bestellungen bleiben, ohne Kontobezug)
    if ((req.method === 'GET' && p === '/api/admin/user-export') || (req.method === 'POST' && p === '/api/admin/user-delete')) {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      let id = url.searchParams.get('id');
      if (req.method === 'POST') { try { id = jsonAusAnfrage(await readBody(req, 16 * 1024))?.id; } catch { id = null; } }
      const u = typeof id === 'string' ? users.find((x) => x.id === id) : null;
      if (!u) return send(res, 404, { ok: false, error: 'Kundenkonto unbekannt' });
      if (req.method === 'GET') {
        res.setHeader('Content-Disposition', `attachment; filename="formsam-konto-${u.id.slice(0, 8)}.json"`);
        res.setHeader('Cache-Control', 'no-store');
        return send(res, 200, await kontoExport(u, { inhaber: isInhaber(req) }));
      }
      const n = await kontoLoeschen(u, 'im Admin');
      return send(res, 200, { ok: true, bestellungen: n });
    }
    const mAdminOrder = p.match(/^\/api\/admin\/order\/([A-Z0-9-]+)$/);
    if (req.method === 'GET' && mAdminOrder) {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      try { return send(res, 200, { ok: true, order: await readOrder(mAdminOrder[1]) }); }
      catch { return send(res, 404, { ok: false, error: 'Bestellung unbekannt' }); }
    }
    if (p === '/api/admin/export') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      // Backup ohne Geheimnisse (SMTP-Passwort, PayPal-Secret, Admin-Passwort, Zugriffsschlüssel der Belege) — die Datei landet im Download-Ordner
      return send(res, 200, { exportedAt: new Date().toISOString(), settings: adminSettingsView({ mitFinanzen: true }), orders: (await listOrders()).map(ohneSchluessel) });
    }
    if (p === '/api/admin/orders.csv') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      const orders = await listOrders();
      // Datum/Uhrzeit in deutscher Zeit wie auf Belegen und in Mails (der Server läuft in UTC) — sonst stünde eine Bestellung vom
      // 1.1. 00:30 in der CSV am 31.12. und im Vorjahr
      const dtCsv = (iso) => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleString('de-DE', { timeZone: TZ }) : '');
      // Formel-Injection (Excel/Calc): Zellen, die mit = + - @ Tab/CR beginnen, bekommen ein Hochkomma (OWASP)
      const csvEsc = (v) => {
        let s = String(v ?? '');
        if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
        return `"${s.replace(/"/g, '""')}"`;
      };
      // „Summe“ = zu zahlender Betrag (wie bisher, damit vorhandene Importe nicht verrutschen); hinten angehängt: Rechnungsbetrag
      // (Gesamtbetrag der Rechnung, Guthaben zählt als Zahlung), davon Guthaben, Gutschriftbetrag (erledigte Erstattung)
      const eur = (v) => euro(v).toFixed(2).replace('.', ',');
      // „Set-Rabatt“ (Σ der Set-Rabatte, Admin → Startseite → Sets) ganz hinten — auch sie verschiebt keine vorhandene Spalte
      const rows = [['Bestellung', 'Datum', 'Status', 'Zahlart', 'Rechnung', 'Name', 'E-Mail', 'Straße', 'PLZ', 'Ort', 'Positionen', 'Gutschein', 'Aktion', 'Summe', 'Tracking', 'Versender', 'Bezahlt am', 'Versendet am', 'Reklamation', 'Rechnungsbetrag', 'davon Guthaben', 'Gutschriftbetrag', 'Set-Rabatt'].join(';')];
      for (const o of orders) {
        const sb = stornoBetraege(o);
        rows.push([
          csvEsc(o.orderId), csvEsc(dtCsv(o.createdAt)), csvEsc(o.status || 'neu'),
          csvEsc(o.payment || ''), csvEsc(o.invoiceNo ? `${o.invoiceNo}${o.storno?.nr ? ` (storniert: ${o.storno.nr})` : ''}` : ''), csvEsc(o.customer?.name || o.name || ''),
          csvEsc(o.customer?.email || o.email || ''), csvEsc(o.customer?.street || ''), csvEsc(o.customer?.zip || ''),
          csvEsc(o.customer?.city || ''),
          csvEsc((o.lines || []).map((l) => `${l.qty}x ${itemLabel(l, { mitAktion: true })}`).join(' | ')),
          csvEsc(o.coupon ? o.coupon.code : ''),
          // alle betroffenen Aktionen: „Name / −30 % auf Gehämmert / 7,47 | Name2 / −10 % auf alles / 2,49“ (ältere Bestellungen: ohne Geltungsbereich)
          csvEsc(orderAktionen(o).map((a) => `${a.name} / −${a.prozent} %${a.produkte !== undefined || a.muster !== undefined ? ` ${aktionScopeLabel(a, (o.lines || []).some((l) => l.product === 'lampe'))}` : ''} / ${euro(a.ersparnis).toFixed(2).replace('.', ',')}`).join(' | ')),
          csvEsc((o.total ?? 0).toFixed(2).replace('.', ',')), csvEsc(o.trackingNo || ''),
          csvEsc(CARRIER_LABELS[o.carrier] || ''),
          csvEsc(dtCsv(o.paidAt)),
          csvEsc(dtCsv(o.shippedAt)),
          csvEsc(o.reklamation ? `${REKLA_STATUS[o.reklamation.status] || o.reklamation.status} / ${REKLA_ART[o.reklamation.art] || o.reklamation.art} / ${euro(o.reklamation.betrag).toFixed(2).replace('.', ',')}` : ''),
          csvEsc(o.invoiceNo ? eur(sb.entgelt) : ''), csvEsc(sb.guth ? eur(sb.guth.off) : ''), csvEsc(refundAmount(o) ? eur(refundAmount(o)) : ''),
          csvEsc(euro(o.setRabatt) > 0 ? eur(o.setRabatt) : ''),
        ].join(';'));
      }
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="formsam-bestellungen.csv"' });
      return res.end('﻿' + rows.join('\n'));
    }
    // --- Finanzen (Admin → 📈 Financial Deep Dive; nur Inhaber — NUR_INHABER prüft schon oben, hier noch einmal): Auswertung (JSON),
    // CSV der Positionen, Kostensätze (settings.finanzen) und je Bestellung der Schalter „nicht in der Auswertung“ (order.finanzenAus).
    // Gerechnet wird nur in lib/finanzen.js — Tabelle, P&L, KPI und CSV kommen aus derselben Auswertung (finanzAuswertung, Abschnitt „Finanzen“).
    if (p === '/api/admin/finanzen' || p === '/api/admin/finanzen.csv' || p.startsWith('/api/admin/finanzen/')) {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      if (!isInhaber(req)) return send(res, 403, NUR_INHABER_FEHLER);
      if (req.method === 'GET' && (p === '/api/admin/finanzen' || p === '/api/admin/finanzen.csv')) {
        // Zeitraum ?von=JJJJ-MM-TT&bis=JJJJ-MM-TT (einschließlich, deutsche Zeit; ohne = alles bis heute) oder eine Vorgabe
        // ?zeitraum=heute|woche|monat|ytd|vorjahr|gesamt (vom Server in deutscher Zeit bestimmt — die Uhr des Browsers zählt nicht)
        const vorgabe = url.searchParams.get('zeitraum');
        const vz = vorgabe ? finanzLib.zeitraumVorgabe(String(vorgabe), heuteBerlin()) : null;
        if (vorgabe && !vz) return send(res, 400, { ok: false, error: `Zeitraum: unbekannte Vorgabe (${finanzLib.ZEITRAUM_VORGABEN.join(', ')}).` });
        const von = vz ? vz.von : String(url.searchParams.get('von') || ''), bis = vz ? vz.bis : String(url.searchParams.get('bis') || '');
        if ((von && !finanzLib.datumOk(von)) || (bis && !finanzLib.datumOk(bis))) return send(res, 400, { ok: false, error: 'Zeitraum: Datum bitte als JJJJ-MM-TT.' });
        if (von && bis && von > bis) return send(res, 400, { ok: false, error: 'Zeitraum: „von“ liegt nach „bis“.' });
        const a = await finanzAuswertung({ von, bis });
        if (p === '/api/admin/finanzen.csv') {
          // ?q= wie die Suche im Admin: Bestellnummer oder Design-Code, ohne Rücksicht auf Groß-/Kleinschreibung, Leerzeichen und Bindestriche
          const q = finanzSuche(url.searchParams.get('q'));
          const zeilen = q ? a.zeilen.filter((z) => finanzSuche(z.orderId).includes(q) || finanzSuche(z.code).includes(q)) : a.zeilen;
          res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store',
            'Content-Disposition': `attachment; filename="formsam-finanzen-${a.zeitraum.von}-bis-${a.zeitraum.bis}.csv"` });
          return res.end(finanzLib.finanzenCsv(zeilen));
        }
        return send(res, 200, { ok: true, ...a, felder: finanzLib.FINANZ_FELDER, druck: settings.printing, normalHeight: NORMAL_HEIGHT, kleinunternehmer: !!settings.company?.kleinunternehmer });
      }
      // Kostensätze: streng geprüft (400 mit Meldung, nichts gespeichert). stand = gespeichertAt der Sätze, auf denen das Formular beruht
      // (null = noch nie gespeichert): inzwischen anderswo gespeichert → 409 mit dem aktuellen Stand. Eigener Stand statt settings.rev —
      // die übrigen Einstellungen (Speichern-Leiste) schreiben settings.finanzen nie, ein offener Tab dort bekommt so keinen falschen Konflikt
      if (req.method === 'POST' && p === '/api/admin/finanzen/einstellungen') {
        const body = await readJson(req, 16 * 1024);
        if (body.stand !== undefined && body.stand !== (settings.finanzen?.gespeichertAt ?? null)) {
          return send(res, 409, { ok: false, code: 'stand', error: 'Die Kostensätze wurden inzwischen geändert – bitte neu laden.', einstellungen: settings.finanzen });
        }
        let neu;
        // feld: Schlüssel des ungültigen Felds — der Admin markiert es und setzt den Cursor hinein
        try { neu = finanzLib.einstellungenAus(body.einstellungen, settings.finanzen, { von: adminVon(req)?.name || '' }); } catch (err) { return send(res, err.httpCode || 400, { ok: false, error: err.message, ...(err.feld ? { feld: err.feld } : {}) }); }
        settings.finanzen = neu;
        await saveSettings();
        console.log(`📈 Finanzen: Kostensätze von ${adminName(req)} gespeichert – ${finanzLib.FINANZ_FELDER.map((f) => `${f.label} ${neu[f.key]} ${f.einheit}`).join(', ')}${neu.fixkostenAb ? `, Fixkosten ab ${neu.fixkostenAb}` : ''}`);
        return send(res, 200, { ok: true, einstellungen: settings.finanzen });
      }
      // „Nicht in der Auswertung“ (z. B. Testbestellung): { orderId, aus: true|false } → { ok, order } wie order-update, mit Eintrag im Verlauf
      if (req.method === 'POST' && p === '/api/admin/finanzen/auswertung') {
        const body = await readJson(req, 4 * 1024);
        const { orderId, aus } = body;
        if (!orderIdOk(orderId)) return send(res, 400, { ok: false, error: 'Ungültige Bestellnummer' });
        if (typeof aus !== 'boolean') return send(res, 400, { ok: false, error: '„aus“ muss true oder false sein' });
        let order;
        const release = await lockOrder(orderId);
        try {
          try { order = await readOrder(orderId); } catch { return send(res, 404, { ok: false, error: 'Bestellung unbekannt' }); }
          if ((order.finanzenAus === true) !== aus) {
            if (aus) order.finanzenAus = true; else delete order.finanzenAus;
            addHistory(order, order.status, aus ? 'Nicht in der Finanzauswertung (z. B. Testbestellung)' : 'Wieder in der Finanzauswertung', 'admin');
            await writeOrder(order);
            console.log(`📈 Finanzen: ${orderId} ${aus ? 'aus der Auswertung genommen' : 'wieder in der Auswertung'} von ${adminName(req)}`);
          }
        } finally { release(); }
        return send(res, 200, { ok: true, order });
      }
      return send(res, 404, { ok: false, error: 'Unbekannte Finanz-Anfrage' });
    }
    // Kompatibel: alter Kurz-Endpoint (nur Status)
    if (req.method === 'POST' && p === '/api/admin/order-status') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      const { orderId, status, stand } = await readJson(req);
      if (!orderIdOk(orderId)) return send(res, 400, { ok: false, error: 'Ungültige Bestellnummer' });
      if (!STATUSES.includes(status)) return send(res, 400, { ok: false, error: 'Ungültiger Status' });
      if (standUngueltig(stand)) return send(res, 400, { ok: false, error: 'Ungültiger Stand' });
      let order, prevStatus;
      const release = await lockOrder(orderId);
      try {
        try { order = await readOrder(orderId); } catch { return send(res, 404, { ok: false, error: 'Bestellung unbekannt' }); }
        prevStatus = order.status;
        // wie order-update: veralteter Stand bzw. Rückschritt → 409
        if (!standPasst(order, stand)) return send(res, 409, { ok: false, code: 'stand', error: 'Inzwischen geändert – bitte neu laden', order });
        const wechselFehler = statusWechselFehler(order, status);
        if (wechselFehler) return send(res, 409, { ok: false, code: 'status', error: wechselFehler, order });
        const sperre = status !== 'storniert' && order.status === 'storniert' ? stornoAufhebenSperre(order) : null;
        if (sperre) return send(res, 409, { ok: false, code: 'storno', error: sperre });
        const offenSperre = kasseOffenSperre(order, status);
        if (offenSperre) return send(res, 409, { ok: false, code: 'kasse-offen', error: offenSperre });
        setOrderStatus(order, status, null, 'admin');
        if (order.status === 'storniert') await stornoBeleg(order, { nachholen: prevStatus === 'storniert' });
        await writeOrder(order);
      } finally { release(); }
      send(res, 200, { ok: true, order });
      if (order.status !== prevStatus) await runHook('statusChanged', order, prevStatus, { notify: true });
      return;
    }
    // --- E-Mail (Admin): Vorschau & Versand zu einer Bestellung, Testmail, Protokoll, erneut senden
    if (req.method === 'POST' && (p === '/api/admin/mail-preview' || p === '/api/admin/mail-send')) {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      try {
        const body = await readJson(req, 256 * 1024);
        if (!orderIdOk(body.orderId)) return send(res, 400, { ok: false, error: 'Ungültige Bestellnummer' });
        let order;
        try { order = await readOrder(body.orderId); } catch { return send(res, 404, { ok: false, error: 'Bestellung unbekannt' }); }
        // Dieselben Anhänge wie beim automatischen Versand (Bestätigung: Rechnung + Rechtstexte, Storno-/Reklamationsmail: Beleg-PDF);
        // die Vorschau nennt sie nur
        const art = body.kind === 'status' ? `status:${String(body.status || order.status || '')}`
          : body.kind === 'reklamation' ? `reklamation:${String(body.phase || '')}` : String(body.kind || '');
        const attachments = await mailAnhaenge(order, art);
        const m = renderOrderMail(order, { ...body, anhaenge: attachments.map((a) => a.filename) });
        const cust = customerAddress(order);
        if (p === '/api/admin/mail-preview') return send(res, 200, { ok: true, subject: m.subject, html: m.html, text: m.text, to: cust.email, kind: m.kind });
        if (!isEmail(cust.email)) return send(res, 400, { ok: false, error: 'Die Bestellung hat keine gültige Kunden-E-Mail' });
        // Zahlungserinnerung höchstens einmal je Kalendertag (deutsche Zeit): für die Dauer des Versands reserviert (erinnerungLaeuft),
        // geprüft an der frisch gelesenen Bestellung — mailErgebnis hat eine eben zugestellte Erinnerung dort schon vermerkt
        const erinnerung = m.key === 'zahlungserinnerung';
        if (erinnerung) {
          if (erinnerungLaeuft.has(order.orderId)) return send(res, 409, { ok: false, error: 'Die Zahlungserinnerung wird gerade gesendet – eine je Tag' });
          erinnerungLaeuft.set(order.orderId, 'senden');
        }
        try {
          if (erinnerung) {
            let frisch = order;
            try { frisch = await readOrder(order.orderId); } catch { /* wie oben gelesen */ }
            const um = erinnertHeute(frisch);
            if (um) return send(res, 409, { ok: false, error: `Heute ist schon eine Zahlungserinnerung rausgegangen (um ${um} Uhr) – eine je Tag` });
          }
          // Vermerk an der Bestellung (Historie, mailsSent[key]) schreibt der Mailer über mailErgebnis — auch bei Fehlern
          const r = await mailer.send({ to: cust, subject: m.subject, text: m.text, html: m.html, attachments, kind: m.kind, ref: order.orderId, orderId: order.orderId, key: m.key });
          if (!r.ok && /nicht eingerichtet/.test(r.error || '')) r.error += ' – die Nachricht liegt im Versandprotokoll und kann nach der Einrichtung erneut gesendet werden';
          return send(res, 200, { ok: !!r.ok, id: r.id, error: r.error || '' });
        } finally { if (erinnerung) erinnerungLaeuft.delete(order.orderId); }
      } catch (err) {
        return send(res, err.httpCode || 500, { ok: false, error: err.message || 'Serverfehler' });
      }
    }
    if (req.method === 'POST' && p === '/api/admin/mail-test') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      try {
        const body = await readJson(req, 64 * 1024);
        const to = String(body.to || '').trim();
        if (to && !isEmail(to)) return send(res, 400, { ok: false, error: 'Ungültige Empfängeradresse', log: [] });
        const override = {};
        if (body.settings && typeof body.settings === 'object') for (const k of MAIL_KEYS) if (body.settings[k] !== undefined) override[k] = body.settings[k];
        const r = await mailer.test(override, to);
        return send(res, 200, { ok: !!r.ok, error: r.error || '', log: r.log || [] });
      } catch (err) {
        return send(res, err.httpCode || 500, { ok: false, error: err.message || 'Serverfehler', log: [] });
      }
    }
    if (p === '/api/admin/mail-log') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      try {
        const limit = parseInt(url.searchParams.get('limit'), 10) || 200;
        return send(res, 200, { ok: true, entries: await mailer.list({ limit }), config: mailer.config() });
      } catch (err) {
        return send(res, 500, { ok: false, error: err.message || 'Serverfehler' });
      }
    }
    // Übersicht: endgültig gescheiterte Mails (30 Tage, nicht ausgeblendet) + Zahl der Mails, die auf einen weiteren Versuch warten
    if (p === '/api/admin/mail-probleme') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      try {
        return send(res, 200, { ok: true, ...(await mailer.problems()), aktiv: mailer.config().active });
      } catch (err) {
        return send(res, 500, { ok: false, error: err.message || 'Serverfehler' });
      }
    }
    if (req.method === 'POST' && p === '/api/admin/mail-quittieren') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      try {
        const { id } = await readJson(req, 16 * 1024);
        if (typeof id !== 'string' || !(id === 'alle' || /^[a-z0-9]{6,40}$/.test(id))) return send(res, 400, { ok: false, error: 'Ungültige Protokoll-ID' });
        return send(res, 200, await mailer.quittieren(id));
      } catch (err) {
        return send(res, err.httpCode || 500, { ok: false, error: err.message || 'Serverfehler' });
      }
    }
    if (req.method === 'POST' && p === '/api/admin/mail-resend') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'Nicht angemeldet' });
      try {
        const { id } = await readJson(req, 16 * 1024);
        if (typeof id !== 'string' || !/^[a-z0-9]{6,40}$/.test(id)) return send(res, 400, { ok: false, error: 'Ungültige Protokoll-ID' });
        // „Erneut“ auf eine Zahlungserinnerung: die Bestellung für die Dauer des Versands reservieren (wie der Knopf im Drawer) —
        // der Mailer erzeugt sie frisch (frischBauen), also mit Zahlstand, Tagesgrenze und Frist von heute
        const e = await mailer.eintrag(id);
        const erinnerung = e?.kind === 'zahlungserinnerung' ? mailOrderId(e) : '';
        if (erinnerung) {
          if (erinnerungLaeuft.has(erinnerung)) return send(res, 409, { ok: false, error: 'Die Zahlungserinnerung wird gerade gesendet – eine je Tag' });
          erinnerungLaeuft.set(erinnerung, id);
        }
        try {
          const r = await mailer.resend(id);
          return send(res, 200, { ok: !!r.ok, error: r.error || '' });
        } finally { if (erinnerung && erinnerungLaeuft.get(erinnerung) === id) erinnerungLaeuft.delete(erinnerung); }
      } catch (err) {
        return send(res, err.httpCode || 500, { ok: false, error: err.message || 'Serverfehler' });
      }
    }
    // Druckzettel (Seite, A4) — nur mit Admin-Kopf (die Oberfläche lädt ihn per fetch; ein Passwort in der URL landet in Verlauf und Logs)
    const mZettel = p.match(/^\/admin\/druckzettel\/([A-Z0-9-]+)$/);
    if (req.method === 'GET' && mZettel) {
      if (!isAdmin(req)) return send(res, 401, 'Nicht angemeldet – bitte über den Admin-Bereich öffnen.', 'text/plain; charset=utf-8');
      let order;
      try { order = await readOrder(mZettel[1]); } catch { return send(res, 404, 'Bestellung unbekannt', 'text/plain; charset=utf-8'); }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(druckzettelHTML(order));
    }

    // --- Rechtsseiten (lib/legal.js) — /impressum /datenschutz /agb /widerruf /versand, mit oder ohne Slash am Ende
    const mLegal = p.match(/^\/([a-z]+)\/?$/);
    if (mLegal && LEGAL_ROUTES.includes(mLegal[1]) && (req.method === 'GET' || req.method === 'HEAD')) {
      const slug = mLegal[1];
      const mod = await legalModule();
      let html = null, code = 503;
      if (mod) {
        try {
          html = await mod.renderLegalPage(slug, { settings, baseUrl: baseUrlFor(settings) });
          code = typeof html === 'string' ? 200 : 404;
        } catch (err) { console.error(`Rechtsseite /${slug} fehlgeschlagen:`, err?.message || err); }
      }
      const out = code === 200 ? html : code === 503 ? legalFallbackHTML(slug) : 'Nicht gefunden';
      // gepackt wie die statischen Dateien (die Seiten sind 40–60 KB; je Inhalt einmal gzip 9/Brotli, siehe sendeGepackt)
      return sendeGepackt(req, res, code, {
        'Content-Type': code === 404 ? 'text/plain; charset=utf-8' : 'text/html; charset=utf-8', 'Cache-Control': 'no-cache',
        ...(code === 503 ? { 'Retry-After': '300' } : {}),
      }, `recht:${slug}`, out);
    }

    // --- Seiten Uhren („Coming soon“) und FAQ im Startseiten-Look (lib/seiten.js) — hinter dem Wartungstor wie die Startseite
    if (await eigeneSeite(req, res, p, url)) return;
    // --- Produktseiten /vasen, /vasen/<slug>, /sets/<slug> (lib/produktseiten.js) — hinter dem Wartungstor
    if (await produktSeite(req, res, p, url)) return;

    // --- robots.txt und sitemap.xml aus der öffentlichen Adresse (robots.txt ist auch im Wartungsmodus erreichbar: „Disallow: /“)
    if ((p === '/robots.txt' || p === '/sitemap.xml') && (req.method === 'GET' || req.method === 'HEAD')) {
      const txt = p === '/robots.txt' ? robotsTxt() : sitemapXml();
      // Wartung: „Disallow: /“ nur kurz gültig — Google hält robots.txt sonst bis zu 24 h, kürzt das aber nach max-age
      const cache = p === '/robots.txt' && wartungAktiv() ? 'max-age=300' : 'no-cache';
      res.writeHead(200, { 'Content-Type': MIME[path.extname(p)], 'Cache-Control': cache, 'Content-Length': Buffer.byteLength(txt) });
      return res.end(req.method === 'HEAD' ? undefined : txt);
    }
    // --- /llms.txt: Kurzbeschreibung für Sprachmodelle, Werte live aus den Einstellungen (lib/seiten.js llmsText) — hinter dem Wartungstor
    if (p === '/llms.txt' && (req.method === 'GET' || req.method === 'HEAD')) {
      const txt = seitenLib.llmsText(llmsDaten());
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Length': Buffer.byteLength(txt) });
      return res.end(req.method === 'HEAD' ? undefined : txt);
    }
    // --- Entwürfe-Galerie: /entwuerfe (Startseite, springt zum Bereich), Teilen-Seiten /e/<id> und Ersteller-Seiten /von/<Kennung> (Vorschau für soziale Netzwerke)
    if ((p === '/entwuerfe' || p === '/entwuerfe/' || p.startsWith('/e/') || p.startsWith('/von/')) && (req.method === 'GET' || req.method === 'HEAD')) {
      if (await galerieSeite(req, res, p, url) !== false) return;
    }
    // --- Startseite: Canonical und Vorschau-Adressen aus der öffentlichen Adresse (sonst wie eine statische HTML-Datei)
    if ((p === '/' || p === '/index.html') && (req.method === 'GET' || req.method === 'HEAD')) {
      const sp = startseite();
      if (sp) return sendeGepackt(req, res, 200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' }, 'startseite', sp.html, { etagBasis: sp.basis });
    }

    // --- Unbekannte API-Adresse bzw. Methode: JSON statt Datei-Suche (405 nur für bekannte Nur-Lese-Adressen)
    if (p.startsWith('/api/')) {
      if (p === '/api/auth/me') { res.setHeader('Allow', 'GET, HEAD'); return send(res, 405, { ok: false, error: 'Methode nicht erlaubt' }); }
      return sendNichtGefunden(req, res, p, url);
    }

    // --- Seiten & Dateien: nur GET/HEAD (POST /__wartung beantwortet wartungTor vorher)
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      return send(res, 405, 'Methode nicht erlaubt', 'text/plain; charset=utf-8');
    }
    if (p === '/favicon.ico') {
      const ico = path.join(PUBLIC, 'favicon.ico');
      if (!existsSync(ico)) { res.writeHead(204); return res.end(); }
      res.writeHead(200, { 'Content-Type': MIME['.ico'], 'Cache-Control': 'public, max-age=86400' });
      return createReadStream(ico).pipe(res);
    }
    if (p === '/admin' || p === '/admin/') p = '/admin.html';   // wie /admin.html ausliefern (gzip, ETag)

    // PDF-Fassung eines Belegs (/orders/<ID>/rechnung|gutschrift|storno.pdf) — Schlüssel wie bei der HTML-Fassung. Entsteht beim
    // ersten Abruf aus der gespeicherten HTML-Datei und bleibt danach unverändert; lässt sie sich nicht setzen → 302 auf die HTML-Fassung
    // (mit pdf=0: neue Belegseiten zeigen dann statt des PDF-Links einen Hinweis). dl=1 (Link „PDF herunterladen“) → als Download
    const mPdf = p.match(/^\/orders\/([^/]+)\/(rechnung|gutschrift|storno)\.pdf$/);
    if (mPdf) {
      let order = null;
      if (ORDER_ID_RE.test(mPdf[1])) { try { order = await readOrder(mPdf[1]); } catch { order = null; } }
      const z = orderZugriff(req, url, order, dateiOffen);
      if (z === 'gesperrt') return sendBelegFehler(res, 429);
      if (z !== 'ok' || !existsSync(path.join(ORDERS, mPdf[1], `${mPdf[2]}.html`))) return sendBelegFehler(res, 404);
      const kopf = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' };
      const pdf = await ensureBelegPdf(order, mPdf[2]);
      if (!pdf) {
        const q = new URLSearchParams(url.search);
        q.delete('dl'); q.set('pdf', '0');
        res.writeHead(302, { ...kopf, Location: `/orders/${encodeURIComponent(mPdf[1])}/${mPdf[2]}.html?${q}` });
        return res.end();
      }
      const art = url.searchParams.get('dl') === '1' ? 'attachment' : 'inline';
      res.writeHead(200, { ...kopf, 'Content-Type': PDF_TYP, 'Content-Length': pdf.buffer.length, 'Content-Disposition': `${art}; filename="${pdf.filename}"` });
      return res.end(req.method === 'HEAD' ? undefined : pdf.buffer);
    }
    if (p.startsWith('/orders/')) {
      // Nur Rechnung/Gutschrift (Links in Mails/Konto) und Modelldateien — order.json mit Kundendaten, interner Notiz und
      // Historie wird nie ausgeliefert. Zugriff mit ?k=<accessKey>, Admin-Header oder (Altbestand ohne Schlüssel) allein
      // über die Bestellnummer; sonst 404 ohne Auskunft, zu viele Fehlgriffe je IP → 429 (siehe orderZugriff)
      const m = p.match(/^\/orders\/([^/]+)\/([^/]+)$/);
      const base = m ? m[2] : '';
      const allowed = base === 'rechnung.html' || base === 'gutschrift.html' || base === 'storno.html' || /\.(stl|3mf)$/i.test(base);
      // Druckdatei-Download abgeschaltet (Admin → System): Druckdateien nur noch mit Admin-Anmeldung — Belege bleiben mit Schlüssel abrufbar
      if (m && /\.(stl|3mf)$/i.test(base) && settings.shop?.stlDownload === false && !isAdmin(req)) return sendBelegFehler(res, 404);
      let order = null;
      if (m && allowed && ORDER_ID_RE.test(m[1])) { try { order = await readOrder(m[1]); } catch { order = null; } }
      const z = orderZugriff(req, url, order, dateiOffen);
      // Fehlerseiten als kleine HTML-Seite im formsam-Look (der Link kommt aus einer Mail — kein rohes JSON), ohne jede
      // Auskunft über die Bestellung; Statuscode wie bisher
      if (z === 'gesperrt') return sendBelegFehler(res, 429);
      const file = order ? path.join(ORDERS, m[1], base) : '';
      if (z !== 'ok' || !file.startsWith(ORDERS + path.sep) || !existsSync(file) || !statSync(file).isFile()) {
        return sendBelegFehler(res, 404);
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store',
        // Der Link trägt den Schlüssel: nie als Referrer weitergeben, nicht indexieren
        'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow',
      });
      return createReadStream(file).pipe(res);
    }

    // Statische Dateien — mit Browser-Cache & gzip für Text-Assets. Pfade mit „..“ (auch %2e%2e/%2f) gar nicht erst auflösen;
    // die Datei muss IN public/ liegen (mit Trenner geprüft — ein Nachbarordner wie public-alt/ ist kein Unterordner)
    if (p.includes('\0') || p.split(/[/\\]/).includes('..')) return send(res, 400, { ok: false, error: 'Ungültige URL' });
    let file = path.normalize(path.join(PUBLIC, p === '/' ? 'index.html' : p));
    if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) return send(res, 403, { ok: false, error: 'Verboten' });
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!existsSync(file) || !statSync(file).isFile()) return sendNichtGefunden(req, res, p, url);
    const ext = path.extname(file);
    const stat = statSync(file);
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
    // vendor/fonts/env ändern sich praktisch nie → lange cachen;
    // eigene HTML/JS/CSS mit Revalidierung (ETag aus mtime+Größe, gzip-Fassung mit eigenem ETag)
    const isAsset = p.startsWith('/vendor/') || p.startsWith('/fonts/') || p.startsWith('/env/') || p.startsWith('/img/gallery/');
    headers['Cache-Control'] = isAsset ? 'public, max-age=2592000, immutable' : 'no-cache';
    // Text-Dateien gepackt aus dem Speicher (gepackt: gzip 9 / Brotli 11 je Pfad + mtime + Größe), ETag je Fassung (…-gz, …-br),
    // Vary auch auf der ungepackten Fassung; If-None-Match tolerant (etagTreffer)
    if (KOMPRIMIERBAR.has(ext)) headers.Vary = 'Accept-Encoding';
    const packbar = KOMPRIMIERBAR.has(ext) && stat.size > PACK_MIN && stat.size <= PACK_MAX;
    const basis = `${stat.mtimeMs.toString(36)}-${stat.size.toString(36)}`, q = kodierungen(req);
    const treffer = etagTreffer(req, basis, q, packbar);
    if (treffer) { res.writeHead(304, { ...headers, ETag: treffer }); return res.end(); }
    if (packbar) {
      const [enc, body] = await packWahl(q, gepackt(file, `${stat.mtimeMs}|${stat.size}`, () => readFile(file))).catch(() => [null, null]);
      if (body) {
        res.writeHead(200, { ...headers, ETag: etagFuer(basis, enc), 'Content-Encoding': enc, 'Content-Length': body.length });
        return res.end(req.method === 'HEAD' ? undefined : body);
      }
    }
    headers.ETag = etagFuer(basis, null);
    headers['Content-Length'] = stat.size;
    res.writeHead(200, headers);
    createReadStream(file).pipe(res);
  } catch (err) {
    // Eingabefehler (httpError 4xx: kaputtes JSON → 400, zu großer Body → 413) sind kein Serverfehler
    if (err?.httpCode >= 400 && err.httpCode < 500) return send(res, err.httpCode, { ok: false, error: err.message });
    console.error(err);
    send(res, 500, { ok: false, error: 'Serverfehler' });
  }
}

// Datendateien laden — eine vorhandene, aber unlesbare Datei bricht den Start ab (siehe ladeDatei), bevor irgendetwas geschrieben wird
try {
  loadSettings();
  loadDesigns();
  loadLists();
  loadUsers();
  loadCaptures();
  loadPaypalUnklar();   // nach Einstellungen und Capture-Speicher: unklare PayPal-Einzüge (beschädigt → beiseite, ohne Abbruch)
  loadAuszahlungen();   // Empfehlungsprogramm: data/auszahlungen.json (+ Sperren gelöschter Konten, Prüfsummen alter Codes)
  empfehlungBestandPruefen();   // Empfehlungsprogramm: Teilnahmen von vor den Partner-Links übernehmen (Link bleibt), Felder vervollständigen
  loadGalerie();   // Entwürfe-Galerie (nach Einstellungen und Design-Codes: der Startbestand braucht beide); beschädigt → beiseite, ohne Abbruch
  loadVasenAdressen();   // Adressen der Produktseiten (data/vasen-adressen.json, wächst nur); beschädigt → beiseite, ohne Abbruch
  loadAdmins();   // nach loadSettings: Migration und Abgleich mit settings.adminKeyHash
} catch (err) {
  if (!err?.startAbbruch) throw err;
  console.error(`\n❌ Start abgebrochen: ${err.message}.\n   Der Shop startet nicht mit leeren oder Standard-Daten – sonst wären Konten, Codes oder Einstellungen beim nächsten Speichern überschrieben.\n   ${SICHERUNG_HINWEIS}\n`);
  process.exit(1);
}
loadPreisHistorie();
notePreisHistorie().catch((err) => console.error('Preis-Historie konnte nicht gespeichert werden:', err?.message || err));
// Sicherheitsnetz: ein einzelner Fehler außerhalb der try/catch-Pfade darf den Shop nicht beenden
process.on('unhandledRejection', (err) => console.error('Unbehandelte Promise-Ablehnung:', err));
process.on('uncaughtException', (err) => console.error('Unbehandelte Ausnahme:', err));
// Erst Guthaben-Einlösungen und vergebene Belegnummern aus den Bestellungen lesen, dann Anfragen annehmen — sonst könnte eine
// Bestellung direkt nach dem Start ein schon verbrauchtes Guthaben einlösen oder eine vergebene Nummer bekommen
server.requestTimeout = UPLOAD_ZEIT_MS;   // große Druckdateien über langsame Leitungen (sonst bricht Node nach 5 Minuten ab)
loadCouponUse().catch((err) => console.error('Gutschein-Einlösungen/Belegnummern konnten nicht gelesen werden:', err?.message || err)).then(() => server.listen(PORT, HOST, () => {
  console.log(`formsam Shop läuft → http://${HOST}:${PORT}  (Admin: /admin)`);
  // Abgebrochene Kassen aufräumen: gleich nach dem Start und dann stündlich (Druckdateien nach 48 h, Bestellung nach 14 Tagen)
  setTimeout(() => kassenAufraeumen(), 5000).unref();
  // Produktseiten: Adressen festhalten und die Maße der formsam-Entwürfe im Hintergrund-Thread rechnen (blockiert keine Anfrage)
  setTimeout(() => produktSeitenAufwaermen(), 1500).unref();
  setInterval(() => kassenAufraeumen(), STUNDE_MS).unref();
  // Anfragen älter als 12 Monate löschen (Datenschutzerklärung): beim Start und dann täglich
  const anfragenLauf = () => anfragenAufraeumen().catch((err) => console.error('Anfragen aufräumen fehlgeschlagen:', err?.message || err));
  setTimeout(anfragenLauf, 2000).unref();
  setInterval(anfragenLauf, 24 * STUNDE_MS).unref();
  // Empfehlungsprogramm: IBAN/PayPal-Adresse 30 Tage nach der Auszahlung aus der Anforderung löschen — beim Start und dann täglich
  const zieleLauf = () => auszahlungsZieleLoeschen().catch((err) => console.error('Auszahlungsangaben löschen fehlgeschlagen:', err?.message || err));
  setTimeout(zieleLauf, 2500).unref();
  setInterval(zieleLauf, 24 * STUNDE_MS).unref();
  // Rechtsseiten früh laden, damit ein fehlendes/fehlerhaftes lib/legal.js gleich im Log steht (die Routen versuchen es erneut)
  legalModule().then((m) => {
    if (!m) return;
    console.log('Rechtsseiten: lib/legal.js geladen');
    try { for (const h of m.legalWarnings?.(settings) || []) console.warn(`⚠️  Rechtsseiten: ${h}`); } catch { /* nur Hinweise */ }
  });
  // PDF-Satz früh laden: ein fehlendes/fehlerhaftes lib/html-pdf.js steht gleich im Protokoll (dann Belege als Link, Rechtstexte als HTML)
  pdfModul().then((m) => { if (m) console.log('PDF-Belege: lib/html-pdf.js geladen'); });
  // Outbox laden: wartende Zustellungen aus der Zeit vor dem Neustart sofort weiterverarbeiten
  mailer.resume().catch((e) => console.error('✉️  Outbox konnte nicht geladen werden:', e?.message || e));
}));
