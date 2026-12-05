// formsam — Desktop-Startseite (Neugestaltung ab 701 px): Datenmodell settings.startseite — Vorgaben, Prüfung der Admin-Eingaben
// (POST /api/admin/settings, Schlüssel „startseite“) und öffentliche Sicht (GET /api/startseite). Ohne Server-Zustand: alles, was aus
// anderen Daten kommt (Galerie, Gutscheine, Bestellungen), reicht server.js als Argument herein.
//
// Grundsatz: Nichts wird erfunden. Jeder Teil ist leer, bis der Inhaber im Admin echte Daten pflegt — leer heißt auf der Seite
// „ausgeblendet“ (keine Sterne, keine Siegel, keine Social-Links, kein beworbener Code). Einzige Ausnahme: Sets ohne eigene Pflege
// (sets === null) bilden einen Startbestand aus den kuratierten formsam-Entwürfen der Galerie, ohne Label.
//
// Aufbau settings.startseite (jeder Teil einzeln speicherbar — ein Patch ersetzt nur die Teile, die er enthält):
//   social      { instagram, pinterest, youtube, facebook, tiktok }      https-Adressen der jeweiligen Plattform, '' = nicht zeigen
//   kontakt     { telefonZeigen, erreichbarkeit }                        Telefon aus Firma → Telefon nur mit Häkchen; erreichbarkeit =
//                                                                        freier, wahrer Satz (z. B. „Antwort per E-Mail meist innerhalb von
//                                                                        zwei Werktagen“), '' = keiner. Öffnungszeiten gibt es nicht.
//   aktion      { code }                                                 Gutschein-Code, den Aktionsleiste/-block nennen dürfen ('' = keiner);
//                                                                        öffentlich nur, solange er aktiv, nicht abgelaufen und kein Guthaben ist
//   bewertungen { hinweis, liste[] }                                     Kundenstimmen + Pflichthinweis nach § 5b Abs. 3 UWG (ob und wie
//                                                                        geprüft wird, dass sie von echten Kund:innen stammen). Ohne hinweis
//                                                                        oder ohne Einträge: keine Bewertungen, keine Sterne — nirgends.
//                liste[i] = { id, name, text, sterne 1–5, datum JJJJ-MM-TT, quelle, bestellNr?, einwilligung, zeigen }
//                Anzahl und Schnitt zählen ALLE Einträge (auch die ohne „zeigen“ oder ohne Einwilligung — beide wählen nur die Zitate
//                für die Karten aus), damit die Sterne nicht aus einer Auswahl der besten entstehen. Als Zitat (Vorname, Text, Datum)
//                erscheint eine Stimme nur mit einwilligung === true UND zeigen (Häkchen „Einwilligung liegt vor“ im Admin).
//   siegel[]    { id, name, url, bild?, text?, bestaetigt }              Gütesiegel/Auszeichnungen (url = Nachweis, Pflicht)
//   presse[]    { id, name, url?, bild?, text?, bestaetigt }             Presseberichte (url = Artikel, wenn online)
//                Öffentlich nur mit bestaetigt === true (Häkchen des Inhabers: Siegel gültig und geführt werden darf / Bericht erschienen).
//   zuhause     { zeigen, kundenfotos }                                  „formsam bei dir zuhause“ (Fotos aus Produktfotos & Galerie,
//                                                                        Kategorie galerie): zeigen = Abschnitt auf der Startseite zeigen
//                                                                        (Vorgabe aus, gespeicherte Daten ohne das Feld ebenso — erst mit
//                                                                        Häkchen im Admin); kundenfotos = die Fotos stammen von Kund:innen
//                                                                        (mit Einwilligung) → Überschrift „… bei dir zuhause“; sonst
//                                                                        „Zuhause bei formsam“ (eigene Fotos — nichts vortäuschen)
//   sets        null | [{ id, name, beschreibung, label, eintraege[2–4 Galerie-IDs], aktiv, preis }]
//                null = Startbestand aus kuratierten Entwürfen (startseiteSets), [] = bewusst keine Sets
//                preis = { art: 'summe' } (Summe der Entwürfe, Vorgabe — auch für ältere Daten ohne preis und den Startbestand)
//                      | { art: 'prozent', wert: 1–50 } (Set-Rabatt in ganzen Prozent) | { art: 'fest', wert: € > 0 in ganzen Cent }
//                Gerechnet wird mit public/js/pricing.js setRabatte (Server: computeTotals; Browser: Warenkorb und Abschnitt „Sets“)
'use strict';
import { galerieText, GALERIE_ID_RE } from './galerie.js';
import { SET_PROZENT_MAX } from '../public/js/pricing.js';

export const SOCIAL = {
  instagram: { name: 'Instagram', hosts: ['instagram.com'] },
  pinterest: { name: 'Pinterest', hosts: ['pinterest.com', 'pinterest.de', 'pin.it'] },
  youtube: { name: 'YouTube', hosts: ['youtube.com', 'youtu.be'] },
  facebook: { name: 'Facebook', hosts: ['facebook.com', 'fb.com'] },
  tiktok: { name: 'TikTok', hosts: ['tiktok.com'] },
};
export const QUELLEN = { bestellung: 'aus einer Bestellung', mail: 'per E-Mail', andere: 'auf anderem Weg' };
export const BEWERTUNGEN_MAX = 100, SIEGEL_MAX = 8, PRESSE_MAX = 10, SETS_MAX = 6;
export const NAME_MAX = 40, TEXT_MIN = 10, TEXT_MAX = 600, HINWEIS_MAX = 400, ERREICHBAR_MAX = 120, URL_MAX = 300, LABEL_MAX = 30, SET_NAME_MAX = 40, SET_TEXT_MAX = 200;
export const SET_FEST_MAX = 10000;   // fester Setpreis höchstens 10.000 € (Tippfehler-Bremse)
export const SET_PREISARTEN = { summe: 'Summe der Entwürfe', prozent: 'Set-Rabatt in %', fest: 'Fester Setpreis in €' };
export const ID_RE = /^[a-z0-9]{6,12}$/;
const BILD_RE = /^\/img\/gallery\/[\w.-]{1,120}\.(jpe?g|png|webp)$/i;
const BESTELLNR_RE = /^(FS|OV)-\d{6}-[A-Z0-9]{4,8}$/;
const DATUM_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Vorgaben (frische Kopie): alles leer, Sets = Startbestand */
export const startseiteVorgabe = () => ({
  social: Object.fromEntries(Object.keys(SOCIAL).map((k) => [k, ''])),
  kontakt: { telefonZeigen: false, erreichbarkeit: '' },
  aktion: { code: '' },
  bewertungen: { hinweis: '', liste: [] },
  siegel: [],
  presse: [],
  sets: null,
  zuhause: { zeigen: false, kundenfotos: false },
});

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
const fehler = (msg) => Object.assign(new Error(msg), { httpCode: 400 });
/** Text über galerieText (Steuer-/Bidi-Zeichen raus, ohne < > und Links); wirft 400 mit Meldung */
function text(raw, { min = 0, max, was }) {
  const r = galerieText(raw ?? '', { min, max, fehler: `${was}: ${min ? `${min} bis ${max}` : `höchstens ${max}`} Zeichen, ohne < und >.` });
  if (r.error) throw fehler(r.error);
  return r.text;
}
/** https-Adresse (optional mit erlaubten Hosts, auch Subdomains wie www. oder de.) — '' bleibt '' */
export function urlAus(raw, { was, hosts = null, pflicht = false }) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) { if (pflicht) throw fehler(`${was}: bitte eine Adresse (https://…) angeben.`); return ''; }
  if (s.length > URL_MAX || /[\s<>"'\\]/.test(s)) throw fehler(`${was}: keine gültige Adresse.`);
  let u;
  try { u = new URL(s); } catch { throw fehler(`${was}: keine gültige Adresse (https://…).`); }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) throw fehler(`${was}: nur https-Adressen ohne Anmeldedaten.`);
  const host = u.hostname.toLowerCase();
  if (hosts && !hosts.some((h) => host === h || host.endsWith(`.${h}`))) throw fehler(`${was}: Adresse muss zu ${hosts.join(' / ')} gehören.`);
  return u.href;
}
const bildAus = (raw, was) => {
  if (raw === undefined || raw === null || raw === '') return '';
  if (typeof raw !== 'string' || !BILD_RE.test(raw) || raw.includes('..')) throw fehler(`${was}: Bild nur aus „Produktfotos & Galerie“ (/img/gallery/…).`);
  return raw;
};
const idAus = (raw, gesehen, was) => {
  const id = typeof raw === 'string' && ID_RE.test(raw) ? raw : null;
  if (!id) throw fehler(`${was}: ungültige Kennung.`);
  if (gesehen.has(id)) throw fehler(`${was}: Kennung doppelt.`);
  gesehen.add(id);
  return id;
};
const liste = (raw, max, was) => {
  if (!Array.isArray(raw)) throw fehler(`${was}: Liste erwartet.`);
  if (raw.length > max) throw fehler(`${was}: höchstens ${max} Einträge.`);
  return raw.map((e, i) => { if (!obj(e)) throw fehler(`${was} ${i + 1}: ungültiger Eintrag.`); return e; });
};

/** Heutiges Datum in Berlin (JJJJ-MM-TT) */
export const heuteBerlin = (jetzt = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(jetzt);

// --- Teile prüfen (jede Funktion wirft 400 mit deutscher Meldung oder liefert den bereinigten Teil) ---
export function socialAus(raw) {
  const o = obj(raw);
  if (!o) throw fehler('Social-Links: ungültiges Format.');
  const out = {};
  for (const [k, { name, hosts }] of Object.entries(SOCIAL)) out[k] = urlAus(o[k], { was: name, hosts });
  return out;
}
export function kontaktAus(raw) {
  const o = obj(raw);
  if (!o) throw fehler('Kontakt: ungültiges Format.');
  if (o.telefonZeigen !== undefined && typeof o.telefonZeigen !== 'boolean') throw fehler('Kontakt: Telefon zeigen an oder aus (true/false).');
  return { telefonZeigen: o.telefonZeigen === true, erreichbarkeit: text(o.erreichbarkeit, { max: ERREICHBAR_MAX, was: 'Erreichbarkeit' }) };
}
export function aktionAus(raw) {
  const o = obj(raw);
  if (!o) throw fehler('Beworbener Code: ungültiges Format.');
  const code = typeof o.code === 'string' ? o.code.trim().toUpperCase() : '';
  if (code && !/^[A-Z0-9_-]{2,40}$/.test(code)) throw fehler('Beworbener Code: nur A–Z, 0–9, - und _ (2 bis 40 Zeichen).');
  return { code };
}
/**
 * Kundenstimmen. bestellungGibts(nr) (vom Server, optional) prüft eine angegebene Bestellnummer — eine Stimme mit einer Nummer, zu der es
 * keine abgeschlossene Bestellung gibt, lehnt der Server ab. Ausnahme: dieselbe Stimme (gleiche Kennung) hatte genau diese Nummer schon
 * im gespeicherten Stand (vorher) — sie wurde beim Eintragen geprüft; fehlt die Bestellung inzwischen, blockiert das nicht jedes weitere
 * Speichern der Einstellungen. heute = JJJJ-MM-TT (Datum nicht in der Zukunft).
 */
export function bewertungenAus(raw, { bestellungGibts = null, heute = heuteBerlin(), vorher = null } = {}) {
  const o = obj(raw);
  if (!o) throw fehler('Kundenstimmen: ungültiges Format.');
  const hinweis = text(o.hinweis, { max: HINWEIS_MAX, was: 'Hinweis zur Prüfung der Kundenstimmen' });
  const gesehen = new Set();
  const schonGeprueft = new Set((Array.isArray(vorher?.liste) ? vorher.liste : []).filter((e) => e?.bestellNr).map((e) => `${e.id}|${e.bestellNr}`));
  const out = liste(o.liste ?? [], BEWERTUNGEN_MAX, 'Kundenstimme').map((e, i) => {
    const was = `Kundenstimme ${i + 1}`;
    const sterne = Number(e.sterne);
    if (!Number.isInteger(sterne) || sterne < 1 || sterne > 5) throw fehler(`${was}: Sterne 1 bis 5.`);
    const datum = typeof e.datum === 'string' && DATUM_RE.test(e.datum) && !Number.isNaN(Date.parse(`${e.datum}T12:00:00Z`)) ? e.datum : '';
    if (!datum) throw fehler(`${was}: Datum als JJJJ-MM-TT.`);
    if (datum > heute) throw fehler(`${was}: Datum liegt in der Zukunft.`);
    const quelle = Object.hasOwn(QUELLEN, e.quelle) ? e.quelle : null;
    if (!quelle) throw fehler(`${was}: Herkunft wählen (${Object.values(QUELLEN).join(', ')}).`);
    const bestellNr = typeof e.bestellNr === 'string' && e.bestellNr.trim() ? e.bestellNr.trim().toUpperCase() : '';
    if (bestellNr && !BESTELLNR_RE.test(bestellNr)) throw fehler(`${was}: Bestellnummer wie FS-261129-ABC123.`);
    if (bestellNr && bestellungGibts && !schonGeprueft.has(`${e.id}|${bestellNr}`) && !bestellungGibts(bestellNr)) {
      throw fehler(`${was}: Bestellung ${bestellNr} gibt es nicht (oder sie wurde nie abgeschlossen).`);
    }
    if (e.zeigen !== undefined && typeof e.zeigen !== 'boolean') throw fehler(`${was}: zeigen an oder aus (true/false).`);
    if (e.einwilligung !== undefined && typeof e.einwilligung !== 'boolean') throw fehler(`${was}: Einwilligung ja oder nein (true/false).`);
    return {
      id: idAus(e.id, gesehen, was), name: text(e.name, { min: 2, max: NAME_MAX, was: `${was} – Name` }),
      text: text(e.text, { min: TEXT_MIN, max: TEXT_MAX, was: `${was} – Text` }), sterne, datum, quelle,
      ...(bestellNr ? { bestellNr } : {}), einwilligung: e.einwilligung === true, zeigen: e.zeigen !== false,
    };
  });
  return { hinweis, liste: out };
}
function nachweisListe(raw, max, was, urlPflicht) {
  const gesehen = new Set();
  return liste(raw, max, was).map((e, i) => {
    const w = `${was} ${i + 1}`;
    const bild = bildAus(e.bild, w), t = text(e.text, { max: 120, was: `${w} – Zusatz` });
    if (e.bestaetigt !== undefined && typeof e.bestaetigt !== 'boolean') throw fehler(`${w}: bestätigt ja oder nein (true/false).`);
    return { id: idAus(e.id, gesehen, w), name: text(e.name, { min: 2, max: 80, was: `${w} – Name` }), url: urlAus(e.url, { was: `${w} – Nachweis`, pflicht: urlPflicht }), ...(bild ? { bild } : {}), ...(t ? { text: t } : {}), bestaetigt: e.bestaetigt === true };
  });
}
export const siegelAus = (raw) => nachweisListe(raw, SIEGEL_MAX, 'Siegel', true);
export const presseAus = (raw) => nachweisListe(raw, PRESSE_MAX, 'Presse', false);
/** „formsam bei dir zuhause“: Abschnitt zeigen (nur ausdrücklich — fehlt das Feld in alten Daten, bleibt er aus; fehlt es beim Speichern
 *  aus einem Admin-Tab von vor dem Schalter, bleibt der gespeicherte Stand vorher.zeigen)? Stammen die Galerie-Fotos von Kund:innen
 *  (mit deren Einwilligung)? */
export function zuhauseAus(raw, { vorher = null, laden = false } = {}) {
  const o = obj(raw);
  if (!o) throw fehler('Zuhause: ungültiges Format.');
  if (o.zeigen !== undefined && typeof o.zeigen !== 'boolean') throw fehler('Zuhause: Abschnitt zeigen ja oder nein (true/false).');
  if (o.kundenfotos !== undefined && typeof o.kundenfotos !== 'boolean') throw fehler('Zuhause: Kundenfotos ja oder nein (true/false).');
  const zeigen = o.zeigen === undefined ? !laden && vorher?.zeigen === true : o.zeigen === true;
  return { zeigen, kundenfotos: o.kundenfotos === true };
}
/**
 * Sets: null (Startbestand) oder Liste; galerieIdGibts(id) (vom Server) prüft, dass der Entwurf existiert (Freigabe prüft die Auslieferung).
 * Ein Entwurf, der schon im gespeicherten Stand (vorher) in einem Set stand und inzwischen gelöscht ist (Ersteller zieht zurück, Konto
 * gelöscht, Admin löscht), bleibt erlaubt — sonst ließe sich keine Einstellung mehr speichern. Im Shop fällt er weg (setsOeffentlich;
 * ein Set mit weniger als zwei Entwürfen entfällt ganz), der Admin zeigt ihn als „gibt es nicht mehr“. Nur neu gewählte prüft der Server streng.
 */
/**
 * Preisregel eines Sets (streng): fehlt sie (ältere Daten), gilt { art: 'summe' }. prozent = ganze Zahl 1–50, fest = Betrag > 0 in ganzen
 * Cent (Zahl oder Text wie „79,00“, Komma oder Punkt vor den Cent), höchstens SET_FEST_MAX. Text mit deutschem Tausenderpunkt („1.000“,
 * „1.000,00“) lehnt die Prüfung ab, statt ihn als 1,00 € zu lesen. Wie viel ein Festpreis höchstens spart, begrenzt die Rechnung (pricing.js
 * setAbzug: nie mehr als SET_PROZENT_MAX %). Wirft 400 mit Meldung für das Set „was“.
 */
export function setPreisAus(raw, was) {
  if (raw === undefined || raw === null) return { art: 'summe' };
  const o = obj(raw);
  if (!o || !Object.hasOwn(SET_PREISARTEN, o.art)) throw fehler(`${was}: Preis wählen (${Object.values(SET_PREISARTEN).join(', ')}).`);
  if (o.art === 'summe') return { art: 'summe' };
  const text = typeof o.wert === 'string' ? o.wert.trim().replace(/\s*€$/, '') : null;
  if (o.art === 'fest' && text !== null && /^\d{1,3}(\.\d{3})+(,\d*)?$/.test(text)) throw fehler(`${was}: fester Setpreis ohne Tausenderpunkt (z. B. 1000,00).`);
  const roh = text !== null ? text.replace(',', '.') : o.wert;
  const w = typeof roh === 'number' || (typeof roh === 'string' && /^\d+(\.\d+)?$/.test(roh)) ? Number(roh) : NaN;
  if (o.art === 'prozent') {
    if (!Number.isInteger(w) || w < 1 || w > SET_PROZENT_MAX) throw fehler(`${was}: Set-Rabatt als ganze Zahl von 1 bis ${SET_PROZENT_MAX} %.`);
    return { art: 'prozent', wert: w };
  }
  if (!Number.isFinite(w) || !(w > 0)) throw fehler(`${was}: fester Setpreis größer als 0 € (z. B. 79,00).`);
  if (Math.abs(w * 100 - Math.round(w * 100)) > 1e-6) throw fehler(`${was}: fester Setpreis in ganzen Cent (höchstens zwei Nachkommastellen).`);
  if (w > SET_FEST_MAX) throw fehler(`${was}: fester Setpreis höchstens ${SET_FEST_MAX.toLocaleString('de-DE')} €.`);
  return { art: 'fest', wert: Math.round(w * 100) / 100 };
}
export function setsAus(raw, { galerieIdGibts = null, vorher = null, laden = false, warn = () => {} } = {}) {
  if (raw === null) return null;
  const gesehen = new Set();
  const schonDa = new Set((Array.isArray(vorher) ? vorher : []).flatMap((s) => (Array.isArray(s?.eintraege) ? s.eintraege : [])));
  const gibts = galerieIdGibts ? (x) => schonDa.has(x) || galerieIdGibts(x) : null;
  return liste(raw, SETS_MAX, 'Set').map((e, i) => {
    const was = `Set ${i + 1}`;
    if (!Array.isArray(e.eintraege) || e.eintraege.length < 2 || e.eintraege.length > 4) throw fehler(`${was}: 2 bis 4 Entwürfe.`);
    const ids = e.eintraege.map((x) => (typeof x === 'string' && GALERIE_ID_RE.test(x) ? x : null));
    if (ids.some((x) => !x)) throw fehler(`${was}: ungültige Entwurf-Kennung.`);
    if (gibts && ids.some((x) => !gibts(x))) throw fehler(`${was}: Entwurf ${ids.find((x) => !gibts(x))} gibt es nicht (mehr).`);
    if (e.aktiv !== undefined && typeof e.aktiv !== 'boolean') throw fehler(`${was}: aktiv an oder aus (true/false).`);
    // Beim Start (laden): eine unlesbare Preisregel kostet nur den Set-Preis (Summe), nicht alle Sets. Fehlt das Feld preis beim Speichern
    // (Admin-Tab von vor den Set-Preisen: sein Skript kennt es nicht), bleibt die gespeicherte Regel des Sets mit derselben id — nur ein
    // ausdrückliches { art: 'summe' } setzt zurück (die Oberfläche schickt preis immer mit)
    let preis;
    const alt = !laden && !Object.hasOwn(e, 'preis') && Array.isArray(vorher) ? vorher.find((s) => s && s.id === e.id && s.preis) : null;
    if (alt) preis = setPreisAus(alt.preis, `${was} – Preis`);
    else try { preis = setPreisAus(e.preis, `${was} – Preis`); } catch (err) { if (!laden) throw err; warn(`Startseite: ${err.message} – Summe der Entwürfe eingesetzt`); preis = { art: 'summe' }; }
    return {
      id: idAus(e.id, gesehen, was), name: text(e.name, { min: 2, max: SET_NAME_MAX, was: `${was} – Name` }),
      beschreibung: text(e.beschreibung, { max: SET_TEXT_MAX, was: `${was} – Beschreibung` }), label: text(e.label, { max: LABEL_MAX, was: `${was} – Label` }),
      eintraege: ids, aktiv: e.aktiv !== false, preis,
    };
  });
}

const TEILE = { social: socialAus, kontakt: kontaktAus, aktion: aktionAus, bewertungen: bewertungenAus, siegel: siegelAus, presse: presseAus, sets: setsAus, zuhause: zuhauseAus };

/**
 * Admin-Patch prüfen (POST /api/admin/settings mit „startseite“): nur bekannte Teile; jeder enthaltene Teil wird ganz geprüft und
 * ersetzt, fehlende behalten den gespeicherten Stand. Wirft 400 (nichts wird übernommen) oder liefert das vollständige neue Objekt.
 */
export function startseiteAus(patch, vorher, hilfen = {}) {
  const p = obj(patch);
  if (!p) throw fehler('Startseite: ungültiges Format.');
  const unbekannt = Object.keys(p).find((k) => !Object.hasOwn(TEILE, k));
  if (unbekannt) throw fehler(`Startseite: unbekannter Teil „${String(unbekannt).slice(0, 30)}“.`);
  const out = startseiteLaden(vorher);
  // vorher = gespeicherter Stand dieses Teils: schon geprüfte Bezüge (Bestellnummern, Entwürfe) blockieren das Speichern nicht, wenn es sie nicht mehr gibt
  for (const [k, fn] of Object.entries(TEILE)) if (p[k] !== undefined) out[k] = fn(p[k], { ...hilfen, vorher: out[k] });
  return out;
}

/**
 * Gespeicherten Stand beim Start lesen (tolerant): fehlende Teile → Vorgabe, ein unlesbarer Teil → Vorgabe (mit Meldung über warn) —
 * nie ein Startabbruch, nie erfundene Inhalte.
 */
export function startseiteLaden(raw, warn = () => {}) {
  const out = startseiteVorgabe(), o = obj(raw);
  if (!o) return out;
  for (const [k, fn] of Object.entries(TEILE)) {
    if (o[k] === undefined) continue;
    try { out[k] = fn(structuredClone(o[k]), { heute: '9999-12-31', laden: true, warn }); } catch (err) { warn(`Startseite: ${k} unlesbar (${err.message}) – Vorgabe eingesetzt`); }
  }
  return out;
}

/**
 * Kundenstimmen öffentlich: null ohne Pflichthinweis oder ohne Einträge; Anzahl/Schnitt über alle Einträge, Zitate nur mit
 * Einwilligung UND „zeigen“ (neueste zuerst; die Bestellnummer bleibt intern — öffentlich nur „Kauf geprüft“ = ausBestellung).
 * geprueft = ALLE Einträge sind über die Bestellnummer einer abgeschlossenen Bestellung zugeordnet: nur dann darf die Seite sagen, die
 * Stimmen stammten von Kund:innen (UWG Anhang zu § 3 Abs. 3 Nr. 23b) — sonst heißt der Abschnitt neutral „Stimmen zu formsam“.
 */
export function bewertungenOeffentlich(b) {
  if (!b?.hinweis || !b.liste?.length) return null;
  const summe = b.liste.reduce((s, e) => s + e.sterne, 0);
  return {
    hinweis: b.hinweis, anzahl: b.liste.length, schnitt: Math.round((summe / b.liste.length) * 10) / 10, geprueft: b.liste.every((e) => !!e.bestellNr),
    liste: b.liste.filter((e) => e.zeigen && e.einwilligung === true).sort((a, x) => x.datum.localeCompare(a.datum))
      .map(({ id, name, text: t, sterne, datum, quelle, bestellNr }) => ({ id, name, text: t, sterne, datum, quelle, ausBestellung: !!bestellNr })),
  };
}

/**
 * Beworbener Gutschein öffentlich: nur ein vorhandener, aktiver, nicht abgelaufener Rabatt-Gutschein (kein Guthaben GH-/GS-, keine
 * begrenzte Einlösezahl — sonst wäre die Werbung gleich falsch). → { code, art, wert, mindestwert, gueltigBis, mitAktion } | null
 */
export function aktionCodeOeffentlich(code, coupons, heute = heuteBerlin()) {
  if (!code) return null;
  const c = (Array.isArray(coupons) ? coupons : []).find((x) => x && String(x.code || '').toUpperCase() === code);
  if (!c || !c.active || c.guthaben || /^(GH|GS)-/.test(code) || Number(c.maxEinloesungen) > 0) return null;
  if (c.gueltigBis && String(c.gueltigBis) < heute) return null;
  if (!['percent', 'fixed'].includes(c.type) || !(Number(c.value) > 0)) return null;
  return { code, art: c.type === 'percent' ? 'prozent' : 'euro', wert: Number(c.value), mindestwert: Number(c.minOrder) || 0, gueltigBis: c.gueltigBis || null, mitAktion: !!c.mitAktion };
}

/**
 * Sets öffentlich. eintragVon(id) (vom Server) liefert die öffentlichen Felder eines freigegebenen Entwurfs samt config, sonst null;
 * kuratiert = freigegebene formsam-Entwürfe in Galerie-Reihenfolge (für den Startbestand). Ein Set mit weniger als zwei noch
 * freigegebenen Entwürfen entfällt. preis = Preisregel nur, solange ALLE Entwürfe des Sets freigegeben sind (sonst gälte sie im Warenkorb
 * nicht — setsFuerPreise in server.js), sonst { art: 'summe' }.
 */
export function setsOeffentlich(sets, { eintragVon, kuratiert = [] }) {
  const quelle = sets === null ? startbestandSets(kuratiert) : sets.filter((s) => s.aktiv);
  return quelle.map((s) => {
    const eintraege = s.eintraege.map(eintragVon);
    const preis = eintraege.every(Boolean) && s.preis && s.preis.art !== 'summe' ? { ...s.preis } : { art: 'summe' };
    return { id: s.id, name: s.name, beschreibung: s.beschreibung, label: s.label || '', preis, eintraege: eintraege.filter(Boolean) };
  }).filter((s) => s.eintraege.length >= 2);
}
/**
 * Sets mit Preisregel für die Preisrechnung (computeTotals, /api/pricing): aktiv, Regel ≠ Summe, alle Entwürfe sichtbar (sichtbar(id) vom
 * Server). Der Startbestand (null) hat keine Preisregel. → [{ id, name, preis, eintraege: [Galerie-IDs] }] in der Reihenfolge des Admins
 */
export function setsMitPreis(sets, sichtbar) {
  return (Array.isArray(sets) ? sets : []).filter((s) => s && s.aktiv && s.preis && s.preis.art !== 'summe' && s.eintraege.length >= 2 && s.eintraege.every((id) => sichtbar(id)))
    .map((s) => ({ id: s.id, name: s.name, preis: { ...s.preis }, eintraege: [...s.eintraege] }));
}
/** Beschreibungen des Startbestands (gleich in public/js/admin/startseite-sets.js „Startbestand als Vorlage“) */
export const STARTBESTAND_TEXT = { trio: 'Drei Vasen aus den formsam-Entwürfen, zusammen bestellbar.', duo: 'Zwei Vasen, die zueinander passen.' };
/**
 * Startbestand ohne eigene Pflege: „Trio“ aus den ersten drei, „Duo“ aus den nächsten zwei kuratierten Entwürfen — ohne Label. Reihenfolge
 * = Reihenfolge-Zahl des Admins (sort, wie Admin → Startseite → Sets „Startbestand als Vorlage“), bei Gleichstand wie übergeben: so bleibt
 * das Trio stabil und wechselt nicht mit jedem Herz.
 */
export function startbestandSets(kuratiert) {
  const sortZahl = (x) => (Number.isFinite(+x?.sort) ? +x.sort : 0);
  const ids = [...kuratiert].sort((a, b) => sortZahl(a) - sortZahl(b)).map((e) => e.id);
  const out = [];
  if (ids.length >= 3) out.push({ id: 'trio', name: 'Trio', beschreibung: STARTBESTAND_TEXT.trio, label: '', eintraege: ids.slice(0, 3), aktiv: true, preis: { art: 'summe' } });
  if (ids.length >= 5) out.push({ id: 'duo', name: 'Duo', beschreibung: STARTBESTAND_TEXT.duo, label: '', eintraege: ids.slice(3, 5), aktiv: true, preis: { art: 'summe' } });
  return out;
}

/** Social-Links öffentlich: nur gesetzte, mit Namen → [{ key, name, url }] */
export const socialOeffentlich = (s) => Object.entries(SOCIAL).filter(([k]) => s?.[k]).map(([k, { name }]) => ({ key: k, name, url: s[k] }));

/**
 * Siegel/Presse öffentlich: nur vom Inhaber bestätigte Einträge (bestaetigt), ohne interne Felder; bildGibts(pfad) (vom Server, optional)
 * lässt ein Bild weg, dessen Datei nicht mehr existiert (die Seite zeigt dann den Namen) → [{ id, name, url, bild?, text? }]
 */
export function nachweiseOeffentlich(liste, { bildGibts = null } = {}) {
  return (Array.isArray(liste) ? liste : []).filter((e) => e && e.bestaetigt === true)
    .map(({ id, name, url, bild, text: t }) => ({ id, name, url: url || '', ...(bild && (!bildGibts || bildGibts(bild)) ? { bild } : {}), ...(t ? { text: t } : {}) }));
}
/** „Zuhause“ öffentlich → { zeigen, kundenfotos } (zeigen nur ausdrücklich) */
export const zuhauseOeffentlich = (z) => ({ zeigen: z?.zeigen === true, kundenfotos: z?.kundenfotos === true });

/** Kurzlink-Dienste der Plattformen: als Profil-Adresse für Suchmaschinen (JSON-LD sameAs) ungeeignet — dort nur die volle Profiladresse */
export const KURZLINK_HOSTS = ['pin.it', 'youtu.be', 'fb.com'];
/** sameAs der Startseite (JSON-LD): gepflegte Social-Links, nur https und ohne Kurzlinks → [url] (leer = Feld weglassen) */
export function sameAsAdressen(social) {
  return socialOeffentlich(social).map((x) => String(x.url || '').trim()).filter((u) => {
    try { const h = new URL(u).hostname.replace(/^www\./, ''); return /^https:\/\//i.test(u) && !KURZLINK_HOSTS.includes(h); } catch { return false; }
  });
}

// ---------------------------------------------------------------------------
// Auslieferung der Startseite (server.js startseite()): erst ohneHtmlKommentare, dann kerninfoEinsetzen — beides rein, ohne Server-Zustand
// ---------------------------------------------------------------------------
const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/**
 * HTML-Kommentare entfernen: Im Quelltext (public/index.html) sind sie die Doku des Markups, ausgeliefert werden sie nicht. Innerhalb von
 * <script> und <style> bleibt alles, wie es ist (Import-Map, Inline-Skripte); Sonderformen <!--[ … und <!--> bleiben ebenfalls. Ein Kommentar,
 * der allein auf seinen Zeilen steht, geht samt Zeile; ein eingebetteter nur selbst.
 */
export function ohneHtmlKommentare(html) {
  return String(html).split(/(<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>)/i)
    .map((teil, i) => (i % 2 ? teil : teil
      .replace(/^[ \t]*<!--(?![[>])(?:(?!-->)[\s\S])*-->[ \t]*\r?\n/gm, '')
      .replace(/<!--(?![[>])[\s\S]*?-->/g, '')))
    .join('');
}
/**
 * Kerninfos ohne JavaScript schon im HTML der Startseite (für Suchmaschinen, Vorschauen und langsame Netze) — dieselben Werte, die die
 * Module im Browser danach noch einmal einsetzen (cart.js fillShopInfo, ss-bilder.js heroPreis, startseite.js fuss, ss-vertrauen.js kontakt,
 * app.js applyDownloadSchalter). Ersetzt werden nur genau diese Tags; was nicht gefunden wird, bleibt unverändert. w (server.js startseiteWerte):
 *   mail            Kontaktadresse ('' = keine: Zeilen bleiben verborgen)
 *   lieferzeit      { lang, kurz, dativ }   („5–8 Werktage“, „… einzelne Farben länger“ bzw. „5–12 Werktage“, „5–8 Werktagen“)
 *   liefergebiet    „Deutschland“
 *   heroPreis       HTML für #ss-hero-preis („Vasen ab <span class="ss-preis">…</span> …“, '' = verborgen lassen)
 *   startPreis      Text für #price, #cta-mini-price, #mb-price („18,67 €“: Startgestaltung des Konfigurators; '' = wie in der Datei)
 *   steuer          Text für #ss-fuss-steuer ('' = wie in der Datei)
 *   paypal          PayPal ist eine angebotene Zahlart
 *   telefon         { text, nr } | null      (nur mit „Telefon zeigen“)
 *   erreichbarkeit  freier Satz aus dem Admin ('' = keiner)
 *   stlAus          Druckdatei-Download abgeschaltet (body.stl-aus, Sätze ohne Download)
 */
export function kerninfoEinsetzen(html, w) {
  if (!w) return html;
  let s = String(html);
  const mail = String(w.mail || '').trim(), mailOk = /^[^\s@<>"']+@[^\s@<>"']+$/.test(mail);
  if (mail) {
    s = s.replace(/<span data-kontakt-mail><\/span>/g, `<span data-kontakt-mail>${escHtml(mail)}</span>`)
      .replace(/ data-kontakt-zeile hidden>/g, ' data-kontakt-zeile>');
    if (mailOk) s = s.replace('<a class="ss-t-mail" id="ss-t-mail" data-kontakt-mail></a>', `<a class="ss-t-mail" id="ss-t-mail" data-kontakt-mail href="mailto:${escHtml(mail)}">${escHtml(mail)}</a>`);
  }
  const lz = w.lieferzeit;
  if (lz?.lang) s = s.replace(/(<span data-lieferzeit(?:="(kurz|dativ)")?>)[^<]*(<\/span>)/g, (_, a, art, b) => `${a}${escHtml(art === 'kurz' ? lz.kurz || lz.lang : art === 'dativ' ? lz.dativ || lz.lang : lz.lang)}${b}`);
  if (w.liefergebiet) s = s.replace(/(<span data-liefergebiet>)[^<]*(<\/span>)/g, (_, a, b) => `${a}${escHtml(w.liefergebiet)}${b}`);
  if (w.heroPreis) s = s.replace('<span class="ss-b-hero-preis" id="ss-hero-preis" hidden></span>', () => `<span class="ss-b-hero-preis" id="ss-hero-preis">${w.heroPreis}</span>`);
  if (w.startPreis) {
    const p = escHtml(w.startPreis);
    s = s.replace(/(<span class="price" id="(?:price|cta-mini-price)">)[^<]*(<\/span>)/g, (_, a, b) => `${a}${p}${b}`).replace(/(<b id="mb-price">)[^<]*(<\/b>)/, (_, a, b) => `${a}${p}${b}`);
  }
  if (w.steuer) s = s.replace(/<span id="ss-fuss-steuer">[^<]*<\/span>/, () => `<span id="ss-fuss-steuer">${escHtml(w.steuer)}</span>`);
  if (w.paypal) s = s.replace('<li id="ss-zahl-paypal" hidden>', '<li id="ss-zahl-paypal">');
  const tel = w.telefon, nr = String(tel?.nr || '').replace(/[^\d+]/g, '');
  if (tel?.text && nr.length >= 5) s = s.replace('<li id="ss-t-telefon" hidden>Telefon: <a id="ss-t-telefon-link"></a></li>', () => `<li id="ss-t-telefon">Telefon: <a id="ss-t-telefon-link" href="tel:${nr}">${escHtml(tel.text)}</a></li>`);
  if (w.erreichbarkeit) s = s.replace('<li id="ss-t-erreichbar" hidden></li>', () => `<li id="ss-t-erreichbar">${escHtml(w.erreichbarkeit)}</li>`);
  if (w.stlAus) {
    s = s.replace('<body class="ss">', '<body class="ss stl-aus">')
      .replace(/<span class="stl-an">/g, '<span class="stl-an" hidden>')
      .replace(/<span class="stl-aus" hidden>/g, '<span class="stl-aus">');
  }
  return s;
}
