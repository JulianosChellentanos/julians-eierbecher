// formsam — Empfehlungsprogramm „Empfehlen & verdienen“: Regeln ohne Server-Zustand (Einstellungen prüfen, Codes, Anzeigename,
// Provision je Position, Status aus der Bestellung, Summen je Teilnehmer, Maskierung, CSV). server.js hält die Daten:
//   users.json   user.empfehlung = { code (Normalform; Kennung jeder Teilnahme — als Link/Kassen-Code nur mit linkErlaubt), codeEigen?,
//                                   aktiv, prozent|null (eigener Satz, sonst Standard), beigetretenAt, bedingungenFassung ('' = noch keine
//                                   Zustimmung), zustimmungAt (ISO|null — Voraussetzung für eine Auszahlung), alias, gesperrt, gesperrtAt?,
//                                   beendetAt?, alteCodes? (≤ ALTE_CODES_MAX), partner (null | Freischaltung durch den Inhaber, partnerNorm),
//                                   partnerBeendet? ({ at, von }: zuletzt beendete Freischaltung) }
//   Zwei Stufen: Jede Teilnahme bekommt Provision auf eigene Galerie-Entwürfe; einen persönlichen Link /?ref=CODE und denselben CODE
//   für das Gutscheinfeld der Kasse nur, wenn der Inhaber sie freigeschaltet hat (partner) oder „Link für alle“ an ist (linkErlaubt).
//   Freigeschaltete können Bestellenden einen Rabatt geben (partner.rabatt, wie ein %-Gutschein, kaeuferRabatt).
//   Bestellung   order.empfehlung = { code, userId, quelle?: 'code'|'link' } (Code aus Gutscheinfeld bzw. ?ref der Kasse, serverseitig
//                geprüft), order.coupon.empfehlung = true beim Partner-Rabatt, lines[].galerie = { id, ownerUserId }
//                (Galerie-Entwurf, gesetzt vom Galerie-Teil), order.provisionen = [{ zeile, userId, code, art: 'link'|'galerie', prozent, basis,
//                betrag, halteTage }] — beim Abschluss der Kasse fest gespeichert (Satz, Grundlage und Haltefrist ändern sich danach nie mehr)
//   data/auszahlungen.json  [{ id, userId, at, betrag, art, ziel?, zielMaskiert, kontoinhaber?, status: offen|ausgezahlt|abgelehnt,
//                ausgezahltAt?, ausgezahltArt?, notiz?, guthabenCode?, zielGeloeschtAt?, angelegt? ('admin': vom Shop angelegt) }]
// Der Status einer Provision wird nie gespeichert, sondern aus der Bestellung abgeleitet (provisionStatus): vorgemerkt → wartet
// (Haltefrist ab Versand) → auszahlbar; storniert oder Preis der Vasen voll erstattet → entfällt, eine Teilgutschrift mindert anteilig.

/** Standardwerte (settings.empfehlung) — das Programm ist bis zum Einschalten im Admin aus */
// linkFuerAlle: false = persönlichen Link/Code bekommen nur freigeschaltete Personen; true = jede aktive Teilnahme (ohne Rabatt)
export const EMPFEHLUNG_STANDARD = Object.freeze({ aktiv: false, prozent: 10, prozentGalerie: 10, halteTage: 30, mindestAuszahlung: 25, linkFuerAlle: false });
/** Grenzen der Einstellungen (Admin) und des eigenen Satzes je Teilnehmer */
export const PROZENT_MAX = 50;
export const HALTETAGE_MAX = 365;
export const MINDEST_MAX = 1000;
/** Fassung der Teilnahmebedingungen (/mitmachen) — wird bei der Teilnahme am Konto gespeichert (bedingungenFassung) */
export const BEDINGUNGEN_FASSUNG = '2026-12-01';
/** Zufälliger Code: 7 Zeichen ohne verwechselbare (kein I, L, O, 0, 1) — wie die Design-Codes */
export const CODE_ZEICHEN = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LAENGE = 7;
/** Gültige Codes (Link, Kasse): 4–20 Zeichen A–Z/0–9 in Normalform — eigene Codes des Inhabers („MIA10“) und die zufälligen */
export const CODE_MIN = 4, CODE_MAX = 20;
/** So viele frühere Codes stehen an der Teilnahme (ältere gehen als Prüfsumme in data/empfehlung-codes-alt.json — nie neu vergeben) */
export const ALTE_CODES_MAX = 50;
/** Höchster Rabatt für Bestellende über einen Partner-Code (wie die Provisionssätze) */
export const RABATT_MAX = 50;
/** So lange merkt sich der Browser einen ?ref-Code (mit dem Warenkorb, localStorage) */
export const REF_TAGE = 30;
/** Nach der Auszahlung werden IBAN bzw. PayPal-Adresse nach so vielen Tagen aus der Anforderung gelöscht */
export const ZIEL_LOESCHEN_TAGE = 30;
export const ALIAS_MIN = 2, ALIAS_MAX = 30;
export const AUSZAHLUNG_ARTEN = Object.freeze({ guthaben: 'Guthaben-Code für den Shop', ueberweisung: 'Überweisung', paypal: 'PayPal' });
/** Auszahlungsart aus einer Eingabe → 'guthaben' | 'ueberweisung' | 'paypal' oder null — nur eigene Schlüssel (nie „toString“, „__proto__“ …) */
export const auszahlungsArt = (v) => (typeof v === 'string' && Object.hasOwn(AUSZAHLUNG_ARTEN, v) ? v : null);
export const AUSZAHLUNG_STATUS = { offen: 'angefordert', ausgezahlt: 'ausgezahlt', abgelehnt: 'abgelehnt' };
export const PROVISION_STATUS = { vorgemerkt: 'vorgemerkt', wartet: 'wartet (Haltefrist)', auszahlbar: 'auszahlbar', entfaellt: 'entfällt' };
const TAG_MS = 864e5;

/** Gleicher Satz für Link/Code und Galerie-Entwürfe (auf Hundertstel)? Dann nennen Mail und /mitmachen ihn nur einmal statt „10 % … und
 *  10 % …“ — ein eigener Satz gilt immer für beides. Dieselbe Regel hat public/js/empfehlung.js (Konto, Startseite). */
export const gleicherSatz = (a, b) => Math.round((Number(a) || 0) * 100) === Math.round((Number(b) || 0) * 100);
/**
 * „Du bekommst … vom Preis der Vasen …“ für Teilnehmende mit persönlichem Link (Mail „Dein Empfehlungslink“; das Konto sagt es genauso):
 * bei gleichen Sätzen einmal genannt, sonst beide. pz = Formatierer des Prozentsatzes, nachRabatt = Bestellende bekommen einen Rabatt.
 */
export function provisionSatz({ link, galerie, nachRabatt = false, pz }) {
  const r = nachRabatt ? ' (nach dem Rabatt)' : '';
  return gleicherSatz(link, galerie)
    ? `Du bekommst ${pz(link)} vom Preis der Vasen – für jede Bestellung über deinen Link oder Code${r} ebenso wie für jede bestellte Vase deiner Galerie-Entwürfe, jeweils ohne Versand.`
    : `Du bekommst ${pz(link)} vom Preis der Vasen jeder Bestellung über deinen Link oder Code${r} und ${pz(galerie)} für jede bestellte Vase deiner Galerie-Entwürfe – jeweils ohne Versand.`;
}

/** Cent-genau runden (mit Ausgleich für Gleitkomma-Reste wie 1.005) */
export const cent = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round((n + Math.sign(n) * 1e-9) * 100) / 100 : 0; };
const betragOk = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? cent(n) : 0; };
const err400 = (message) => Object.assign(new Error(message), { httpCode: 400 });

// ---------------------------------------------------------------------------
// Einstellungen
// ---------------------------------------------------------------------------
/** Gespeicherte Einstellungen beim Start: fehlende/kaputte Werte → Standard, Zahlen in ihre Grenzen (Bestand läuft ohne Handarbeit) */
export function einstellungenLaden(raw) {
  const s = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const zahl = (v, min, max, std, ganz = false) => {
    const n = Number(v);
    if (v === null || v === '' || !Number.isFinite(n)) return std;
    const k = Math.min(max, Math.max(min, n));
    return ganz ? Math.round(k) : cent(k);
  };
  return {
    aktiv: s.aktiv === true,
    prozent: zahl(s.prozent, 0, PROZENT_MAX, EMPFEHLUNG_STANDARD.prozent),
    prozentGalerie: zahl(s.prozentGalerie, 0, PROZENT_MAX, EMPFEHLUNG_STANDARD.prozentGalerie),
    halteTage: zahl(s.halteTage, 0, HALTETAGE_MAX, EMPFEHLUNG_STANDARD.halteTage, true),
    mindestAuszahlung: zahl(s.mindestAuszahlung, 0, MINDEST_MAX, EMPFEHLUNG_STANDARD.mindestAuszahlung),
    linkFuerAlle: s.linkFuerAlle === true,
  };
}
/** Prozentsatz aus einer Eingabe (Admin) — 0–50 mit höchstens zwei Nachkommastellen, sonst Fehler (400) */
export function prozentAus(v, feld) {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > PROZENT_MAX || Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) {
    throw err400(`${feld}: Prozent zwischen 0 und ${PROZENT_MAX} (höchstens zwei Nachkommastellen)`);
  }
  return cent(n);
}
/** Einstellungen aus dem Admin streng prüfen (nichts wird geraten): fehlende Felder behalten den bisherigen Wert → neues Objekt */
export function einstellungenAus(patch, bisher) {
  const alt = einstellungenLaden(bisher);
  const p = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : null;
  if (!p) throw err400('Empfehlungen: ungültiges Format');
  const out = { ...alt };
  if (p.aktiv !== undefined) {
    if (typeof p.aktiv !== 'boolean') throw err400('Empfehlungsprogramm: an oder aus (true/false)');
    out.aktiv = p.aktiv;
  }
  if (p.prozent !== undefined) out.prozent = prozentAus(p.prozent, 'Provision Empfehlungslink');
  if (p.prozentGalerie !== undefined) out.prozentGalerie = prozentAus(p.prozentGalerie, 'Provision Galerie-Entwürfe');
  if (p.halteTage !== undefined) {
    const n = Number(p.halteTage);
    if (typeof p.halteTage === 'boolean' || p.halteTage === '' || !Number.isInteger(n) || n < 0 || n > HALTETAGE_MAX) throw err400(`Haltefrist: ganze Tage von 0 bis ${HALTETAGE_MAX}`);
    out.halteTage = n;
  }
  if (p.mindestAuszahlung !== undefined) {
    const n = typeof p.mindestAuszahlung === 'string' ? Number(p.mindestAuszahlung.replace(',', '.')) : p.mindestAuszahlung;
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > MINDEST_MAX || Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) {
      throw err400(`Mindestbetrag für Auszahlungen: 0 bis ${MINDEST_MAX} € (höchstens zwei Nachkommastellen)`);
    }
    out.mindestAuszahlung = cent(n);
  }
  if (p.linkFuerAlle !== undefined) {
    if (typeof p.linkFuerAlle !== 'boolean') throw err400('Empfehlungslink für alle: an oder aus (true/false)');
    out.linkFuerAlle = p.linkFuerAlle;
  }
  return out;
}
/** Rabatt für Bestellende über einen Partner-Code (Admin) — 0–50 % mit höchstens zwei Nachkommastellen, sonst Fehler (400) */
export const rabattAus = (v) => prozentAus(v, 'Rabatt für Besteller');

// ---------------------------------------------------------------------------
// Code und Anzeigename
// ---------------------------------------------------------------------------
/**
 * Code aus Link oder Eingabe → Normalform (Großbuchstaben, ohne Leerzeichen und Bindestriche) oder '' — 4–20 Zeichen A–Z/0–9.
 * Gilt für die zufälligen 7-Zeichen-Codes (auch in alten Links mit Strich „7DY-6VTW“) und für eigene Codes des Inhabers („mia-10“ = MIA10).
 */
export function codeNorm(raw) {
  const s = String(raw ?? '').slice(0, 60).toUpperCase().replace(/[\s-]+/g, '');
  return /^[A-Z0-9]{4,20}$/.test(s) ? s : '';
}
/** Vergleichsform für Partner-Code ⇄ Gutschein-Code (Gutscheine dürfen „-“ und „_“ enthalten): groß, ohne Leerzeichen, - und _ */
export const codeSchluessel = (raw) => String(raw ?? '').slice(0, 80).toUpperCase().replace(/[\s_-]+/g, '');
/** „GH…“ (Guthaben-Codes GH-XXXX-XXXX) und „GS…“ (Gutschriftnummern, ältere Guthaben) sind reserviert */
const RESERVIERT = /^(GH|GS)/;
/**
 * Eigener Code (Admin, Freischaltung) → { code } (Normalform) oder { error }: 4–20 Buchstaben A–Z und Ziffern, mindestens ein Buchstabe,
 * nicht mit GH/GS beginnend. Groß-/Kleinschreibung, Leerzeichen und Bindestriche zählen nicht; andere Zeichen (_, Umlaute, Punkt …)
 * sind ein Fehler statt still entfernt zu werden.
 */
export function codeEigenAus(raw) {
  const fehler = `Code: ${CODE_MIN} bis ${CODE_MAX} Zeichen, nur Buchstaben A–Z und Ziffern, mindestens ein Buchstabe (Leerzeichen und Bindestriche zählen nicht).`;
  if (typeof raw !== 'string' || raw.length > 60 || !/^[A-Za-z0-9\s-]*$/.test(raw)) return { error: fehler };
  const code = raw.toUpperCase().replace(/[\s-]+/g, '');
  if (code.length < CODE_MIN || code.length > CODE_MAX || !/[A-Z]/.test(code)) return { error: fehler };
  if (RESERVIERT.test(code)) return { error: 'Code: „GH…“ und „GS…“ sind für Guthaben und Gutschriften reserviert – bitte anders beginnen.' };
  return { code };
}
/** Neuer, noch nicht vergebener Zufallscode (belegt(code) → true, wenn es ihn schon gibt — auch alte Codes, Gutscheine, gelöschte Konten) */
export function neuerCode(belegt, zufall) {
  for (let versuch = 0; versuch < 1000; versuch++) {
    let c = '';
    for (let i = 0; i < CODE_LAENGE; i++) c += CODE_ZEICHEN[zufall(CODE_ZEICHEN.length)];
    if (RESERVIERT.test(c)) continue;
    if (!belegt(c)) return c;
  }
  throw new Error('Kein freier Empfehlungscode gefunden');
}
const ZUFALL_RE = new RegExp(`^[${CODE_ZEICHEN}]{${CODE_LAENGE}}$`);
/**
 * Code lesbar: eigener Code wie gespeichert („MIA10“), Zufallscode wie die Design-Codes mit Strich nach drei Zeichen („7DY-6VTW“) —
 * ohne eigen nur bei genau 7 Zeichen aus dem Zufalls-Alphabet (sonst unverändert)
 */
export function codeLesbar(c, { eigen = false } = {}) {
  const s = String(c || '');
  return !eigen && ZUFALL_RE.test(s) ? `${s.slice(0, 3)}-${s.slice(3)}` : s;
}
/** Namen, die kein Anzeigename enthalten darf (wirkt sonst wie eine Empfehlung des Shops selbst) — server.js kann weitere übergeben */
export const MARKEN = ['formsam'];
/** Häufige Endungen von Web-Adressen: „ab.de“ gilt auch mit kurzem Namen davor als Adresse (sonst erst ab drei Zeichen, siehe aliasAus) */
const TLD_HAEUFIG = new Set(['de', 'at', 'ch', 'eu', 'com', 'net', 'org', 'info', 'biz', 'io', 'co', 'me', 'shop', 'store', 'online', 'app', 'site', 'link', 'xyz']);
/** Doppelgänger lateinischer Buchstaben (kyrillisch, griechisch, Ziffern) für den Vergleich mit dem Shopnamen — „fоrmsam“, „f0rmsam“ */
const DOPPELGAENGER = { 'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x', 'м': 'm', 'т': 't', 'к': 'k', 'н': 'h', 'в': 'b', 'ѕ': 's', 'і': 'i', 'ј': 'j', 'г': 'r',
  'α': 'a', 'ο': 'o', 'ρ': 'p', 'ε': 'e', 'ν': 'v', 'μ': 'm', 'τ': 't', 'κ': 'k', 'ι': 'i', '0': 'o', '1': 'l', '3': 'e', '4': 'a', '5': 's', '$': 's' };
/**
 * Buchstabenfolge eines Namens für den Markenvergleich → { kern, starts }: klein, ohne Akzente, Doppelgänger ersetzt, nur Buchstaben und
 * Ziffern; starts = Stellen in kern, an denen ein Wort beginnt (nach Leer-/Satzzeichen oder bei „TeamFormsam“ am Großbuchstaben)
 */
function markenKern(t) {
  const zeichen = [...String(t || '').normalize('NFKD').replace(/\p{M}+/gu, '')];
  let kern = '';
  const starts = new Set();
  let vorher = '';   // '' = Wortgrenze, sonst das letzte Zeichen
  for (const ch of zeichen) {
    const klein = ch.toLowerCase();
    const z = DOPPELGAENGER[klein] || klein;
    if (!/[\p{L}\p{N}]/u.test(z)) { vorher = ''; continue; }
    if (!vorher || (ch !== klein && vorher === vorher.toLowerCase() && /\p{L}/u.test(vorher))) starts.add(kern.length);
    kern += z;
    vorher = ch;
  }
  return { kern, starts };
}
/** Marke im Namen, die an einem Wortanfang beginnt → die Marke oder null („Team formsam“, „Form Sam“, „f.o.r.m.s.a.m“ — nicht „Uniformsammler“) */
function enthaeltMarke(alias, marken) {
  const { kern, starts } = markenKern(alias);
  return (Array.isArray(marken) ? marken : []).find((m) => {
    const mk = markenKern(m).kern;
    if (mk.length < 4) return false;
    for (let i = kern.indexOf(mk); i >= 0; i = kern.indexOf(mk, i + 1)) if (starts.has(i)) return true;
    return false;
  }) || null;
}
/**
 * Öffentlicher Anzeigename (erscheint bei Bestellenden als „Empfohlen von …“ und in der Galerie) → { alias } oder { error }.
 * Prüfung wie der Kontoname (eine Zeile, ohne < >, ohne Steuer- und unsichtbare Formatzeichen), dazu 2–30 Zeichen und
 * nichts, was wie ein Link oder eine Adresse aussieht (@, ://, www., „name.de“, auch „name . de“ oder „name(.)de“) — der Name steht bei
 * Fremden im Shop —, und nicht der Name des Shops (auch getrennt geschrieben wie „form sam“ oder „f.o.r.m.s.a.m“, mit Doppelgänger-Zeichen
 * wie „f0rmsam“; nur am Wortanfang, „Uniformsammler“ bleibt erlaubt). Abkürzungen wie „Dr.Med“, „M.Sc.“ oder „St.Pauli“ sind keine Adressen.
 */
export function aliasAus(raw, { marken = MARKEN } = {}) {
  const fehler = `Anzeigename: ${ALIAS_MIN} bis ${ALIAS_MAX} Zeichen, ohne < und >, ohne Links, Web- oder E-Mail-Adressen.`;
  if (typeof raw !== 'string' || raw.length > ALIAS_MAX * 4) return { error: fehler };
  const alias = raw.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const zeichen = [...alias].length;
  if (zeichen < ALIAS_MIN || zeichen > ALIAS_MAX || /[<>@]/.test(alias) || /:\/\/|\bwww\./i.test(alias)) return { error: fehler };
  // Domain-Muster „meinshop.de“, „formsam.com“ — auch „meinshop . de“, „meinshop(.)de“, „meinshop [punkt] de“: Name davor mit mindestens
  // drei Zeichen oder eine häufige Endung; „St. Pauli“, „Anna B.“, „Paula 2.0“ bleiben erlaubt
  const flach = alias.replace(/\s*[([{]\s*(?:\.|dot|punkt)\s*[)\]}]\s*/gi, '.').replace(/\s+\.\s+/g, '.');
  for (const m of flach.matchAll(/([\p{L}\p{N}-]+)\.([a-z]{2,24})(?![\p{L}\p{N}])/giu)) {
    if ([...m[1]].length >= 3 || TLD_HAEUFIG.has(m[2].toLowerCase())) return { error: fehler };
  }
  const marke = enthaeltMarke(alias, marken);
  if (marke) return { error: `Anzeigename: „${String(marke).slice(0, 40)}“ geht hier nicht – sonst sähe es aus, als empfehle der Shop sich selbst. Nimm zum Beispiel deinen Vornamen.` };
  return { alias };
}
/**
 * E-Mail-Adresse für den Vergleich „Besteller = Empfehler?“: klein, ohne Zusatz nach „+“ im lokalen Teil (anna+shop@… = anna@…), bei
 * Gmail ohne Punkte im lokalen Teil (a.nna@gmail.com = anna@googlemail.com) — dieselbe Mailbox zählt als dieselbe Person.
 */
export function mailKern(mail) {
  const s = String(mail ?? '').trim().toLowerCase();
  const at = s.lastIndexOf('@');
  if (at < 1) return s;
  let lokal = s.slice(0, at), domain = s.slice(at + 1);
  const plus = lokal.indexOf('+');
  if (plus > 0) lokal = lokal.slice(0, plus);
  if (domain === 'gmail.com' || domain === 'googlemail.com') { lokal = lokal.replace(/\./g, ''); domain = 'gmail.com'; }
  return `${lokal}@${domain}`;
}

// ---------------------------------------------------------------------------
// Freischaltung (Partner-Link und -Code) und Bestand
// ---------------------------------------------------------------------------
const isoOk = (v) => (typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v)) ? v : null);
const textOk = (v, n) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ').trim().slice(0, n) : '');
/** Rabatt einer gespeicherten Freischaltung lesbar? (Zahl 0–50 — alles andere ist beschädigt und gilt als 0 %, nie als Höchstwert) */
const rabattOk = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= RABATT_MAX;
/**
 * Freischaltung einer Teilnahme (user.empfehlung.partner) in Normalform → Objekt oder null (kein einfaches Objekt, oder weder gültiger
 * Zeitpunkt seit noch bestand — so wird ein beschädigtes „partner: {}“ nie zur Freischaltung):
 *   { seit (ISO|null), von (Admin-Name, ≤ 80), rabatt (0–50, Cent-genau; außerhalb davon 0 — beschädigte Werte geben nie den
 *     Höchstrabatt), mitAktion (bool, nur mit Rabatt > 0), mailAt (ISO|null), bestand?: true (Link von vor den Partner-Links, aus der Migration),
 *     geaendertAt?, geaendertVon? }
 */
export function partnerNorm(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  if (!isoOk(p.seit) && p.bestand !== true) return null;
  const rabatt = rabattOk(p.rabatt) && p.rabatt > 0 ? cent(p.rabatt) : 0;
  const out = {
    seit: isoOk(p.seit), von: textOk(p.von, 80), rabatt,
    mitAktion: rabatt > 0 && p.mitAktion === true,   // „mit Aktion kombinierbar“ gibt es nur mit Rabatt (wie Freischalten/Ändern)
    mailAt: isoOk(p.mailAt),
  };
  if (p.bestand === true) out.bestand = true;
  if (isoOk(p.geaendertAt)) out.geaendertAt = p.geaendertAt;
  if (typeof p.geaendertVon === 'string' && textOk(p.geaendertVon, 80)) out.geaendertVon = textOk(p.geaendertVon, 80);
  return out;
}
/** Gleicher Inhalt (Schlüsselreihenfolge egal) — für die Migration „hat sich etwas geändert?“ */
const gleichWert = (a, b) => {
  const f = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().map((k) => [k, f(x[k])]) : Array.isArray(x) ? x.map(f) : x);
  return JSON.stringify(f(a)) === JSON.stringify(f(b));
};
/**
 * Gespeicherte Teilnahme beim Start prüfen (server.js empfehlungBestandPruefen) → { e, geaendert, uebernommen, ueberlauf, warnungen }.
 * Bestand von vor den Partner-Links (Feld partner fehlt): Eine aktive Teilnahme mit gültigem Code behielt ihren Link — sie gilt als
 * freigeschaltet mit Rabatt 0 (partner.bestand, keine stille Entziehung; auch gesperrte aktive: Entsperren gibt den Link zurück);
 * beendete und aktive ohne gültigen Code (hatten nie einen Link) → partner null.
 * zustimmungAt fehlt → Zeitpunkt der Teilnahme, wenn sie damals den Bedingungen zugestimmt hat (bedingungenFassung), sonst null.
 * Kaputte Felder werden normalisiert (partner — ohne gültiges seit und ohne bestand bzw. kein Objekt → null, Rabatt außerhalb 0–50 →
 * 0 %, je mit Warnung —, Zeitpunkte, alteCodes in Normalform, höchstens ALTE_CODES_MAX — der Überlauf kommt als ueberlauf zurück,
 * damit der Server ihn als Prüfsumme sperrt). Ein zweiter Lauf ändert nichts (idempotent). Kein einfaches Objekt → unverändert (das
 * setzt der Server mit Warnung auf null).
 */
export function teilnahmeLaden(e, { jetzt = new Date().toISOString() } = {}) {
  const leer = { e, geaendert: false, uebernommen: 0, ueberlauf: [], warnungen: [] };
  if (!e || typeof e !== 'object' || Array.isArray(e)) return leer;
  const out = { ...e }, warnungen = [];
  let uebernommen = 0, ueberlauf = [];
  if (!Object.hasOwn(e, 'partner')) {
    const bestand = e.aktiv === true && !!codeNorm(e.code);
    out.partner = bestand ? { seit: isoOk(e.beigetretenAt) || jetzt, von: '', rabatt: 0, mitAktion: false, mailAt: null, bestand: true } : null;
    if (bestand) uebernommen = 1;
  } else if (e.partner !== null) {
    const p = partnerNorm(e.partner);
    if (!p) { out.partner = null; warnungen.push('Freischaltung unlesbar (kein Objekt oder ohne Zeitpunkt) – entfernt'); } else {
      if (e.partner && typeof e.partner === 'object' && Object.hasOwn(e.partner, 'rabatt') && !rabattOk(e.partner.rabatt)) {
        warnungen.push(`Rabatt der Freischaltung unlesbar (${String(e.partner.rabatt).slice(0, 20)}) – auf 0 % gesetzt, bitte im Admin prüfen`);
      }
      out.partner = p;
    }
  }
  if (!Object.hasOwn(e, 'zustimmungAt')) out.zustimmungAt = e.bedingungenFassung ? isoOk(e.beigetretenAt) || jetzt : null;
  else if (e.zustimmungAt !== null && !isoOk(e.zustimmungAt)) out.zustimmungAt = null;
  if (Object.hasOwn(e, 'alteCodes')) {
    const liste = [...new Set((Array.isArray(e.alteCodes) ? e.alteCodes : []).map(codeNorm).filter(Boolean))];
    if (liste.length > ALTE_CODES_MAX) ueberlauf = liste.splice(0, liste.length - ALTE_CODES_MAX);
    if (liste.length) out.alteCodes = liste; else delete out.alteCodes;
  }
  if (Object.hasOwn(e, 'codeEigen') && e.codeEigen !== true) delete out.codeEigen;
  if (Object.hasOwn(e, 'partnerBeendet')) {
    const b = e.partnerBeendet;
    if (b && typeof b === 'object' && isoOk(b.at)) out.partnerBeendet = { at: b.at, von: textOk(b.von, 80) };
    else delete out.partnerBeendet;
  }
  return { e: out, geaendert: !gleichWert(out, e), uebernommen, ueberlauf, warnungen };
}
/**
 * Gilt der persönliche Link bzw. Code dieser Teilnahme (Link /?ref=, Kassen-Code, Teilen-Links der Entwürfe)? Programm an, Teilnahme
 * aktiv, nicht gesperrt, gültiger Code und freigeschaltet — oder „Link für alle“ an. (Die bestätigte E-Mail-Adresse prüft der Server.)
 */
export function linkErlaubt(e, s) {
  return !!s && s.aktiv === true && !!e && typeof e === 'object' && !Array.isArray(e) && e.aktiv === true && e.gesperrt !== true && !!codeNorm(e.code)
    && (!!partnerNorm(e.partner) || s.linkFuerAlle === true);
}
/** Rabatt für Bestellende über den Code dieser Teilnahme (nur Freigeschaltete; sonst 0) */
export const kaeuferRabatt = (e) => (e && typeof e === 'object' ? partnerNorm(e.partner)?.rabatt || 0 : 0);

// ---------------------------------------------------------------------------
// Provision
// ---------------------------------------------------------------------------
/** Eigener Satz eines Teilnehmers (0–50) oder null = Standard */
export function eigenerSatz(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= PROZENT_MAX ? cent(n) : null;
}
/** Preis einer Position, den die Kundschaft für die Vasen zahlt: Positionspreis (nach Aktion und Mengenrabatt) minus ihr Anteil an den
 *  Set-Rabatten (line.setOff, server.js computeTotals — anteilig nach Stückpreis verteilt) → € ≥ 0 */
export const zeilenPreis = (l) => Math.max(0, cent((Number(l?.line) || 0) - Math.max(0, Number(l?.setOff) || 0)));
/**
 * Preis der Vasen einer Bestellung (Bezug für Grundlage und Erstattung) → { summe, rabatt, warenwert }: Σ Positionspreise nach Aktion,
 * Mengenrabatt und Set-Rabatt (zeilenPreis), Rabatt-Gutschein (höchstens bis zur Summe; ein Guthaben ist kein Rabatt), warenwert = summe −
 * rabatt — ohne Versand.
 */
export function warenwertVon(order) {
  const lines = Array.isArray(order?.lines) ? order.lines : [];
  const summe = cent(lines.reduce((s, l) => s + zeilenPreis(l), 0));
  const c = order?.coupon;
  const rabatt = c && c.guthaben !== true && Number(c.off) > 0 ? Math.min(cent(c.off), summe) : 0;
  return { summe, rabatt, warenwert: Math.max(0, cent(summe - rabatt)) };
}
/** Haltefrist eines Schnappschusses (ganze Tage 0–365) oder null */
const halteTageOk = (v) => (Number.isInteger(v) && v >= 0 && v <= HALTETAGE_MAX ? v : null);
/**
 * Provisionen einer Bestellung beim Abschluss der Kasse → [{ zeile, userId, code, art, prozent, basis, betrag, halteTage }] (nur Beträge > 0).
 *   empfaenger(userId, art) → { userId, email, code, prozent: eigener Satz|null } für aktive, nicht gesperrte Teilnehmer mit bestätigter
 *     E-Mail-Adresse, sonst null (server.js empfehlerVon); art = 'galerie' | 'link' — für 'link' nur, wenn ihr persönlicher Link gilt
 *     (freigeschaltet oder „Link für alle“, server.js empfehlerVon(id, { link: true }))
 *   prozentLink / prozentGalerie = Standardsätze aus den Einstellungen (gelten, wenn der Teilnehmer keinen eigenen Satz hat)
 *   halteTage = Haltefrist aus den Einstellungen — steht ab jetzt für diese Bestellung fest (wie Satz und Grundlage)
 * Je Position höchstens eine Provision: ein Galerie-Entwurf (line.galerie.ownerUserId) geht an seinen Ersteller, sonst an den Empfehler
 * aus order.empfehlung (Link). Nie an den Besteller selbst (gleiches Konto oder gleiche E-Mail-Adresse, verglichen mit mailKern) — ist der Ersteller des
 * Entwurfs der Besteller, zählt die Position wie jede andere für den Empfehlungslink.
 * Grundlage je Position: Positionspreis nach Aktion, Mengenrabatt und Set-Rabatt (zeilenPreis: line.line − line.setOff) minus anteiliger
 * Rabatt-Gutschein, ohne Versand und vor Guthaben (ein Guthaben ist ein Zahlungsmittel und mindert die Grundlage nicht) — also das, was die
 * Kundschaft für die Vasen zahlt; bei Regelbesteuerung (order.steuer.kleinunternehmer false) netto. Den Rabatt verteilt die Rechnung
 * anteilig nach diesem Positionspreis, der Rest des Rundens geht an die letzte Position.
 */
export function provisionenBerechnen(order, { empfaenger, prozentLink = EMPFEHLUNG_STANDARD.prozent, prozentGalerie = EMPFEHLUNG_STANDARD.prozentGalerie, halteTage = EMPFEHLUNG_STANDARD.halteTage } = {}) {
  const lines = Array.isArray(order?.lines) ? order.lines : [];
  if (!lines.length || typeof empfaenger !== 'function') return [];
  const { summe, rabatt } = warenwertVon(order);
  const halte = halteTageOk(halteTage) ?? EMPFEHLUNG_STANDARD.halteTage;
  const st = order.steuer;
  const netto = !!st && st.kleinunternehmer === false;
  const satz = Number(st?.satz) > 0 ? Number(st.satz) : 19;
  const kaeuferId = order.userId || null;
  const kaeuferMail = String(order.customer?.email || '').trim() ? mailKern(order.customer.email) : '';
  const selbst = (e) => (kaeuferId && e.userId === kaeuferId) || (!!kaeuferMail && mailKern(e.email) === kaeuferMail);
  const linkId = order.empfehlung && typeof order.empfehlung === 'object' ? order.empfehlung.userId || null : null;
  const out = [];
  let verteilt = 0;
  lines.forEach((l, i) => {
    const preis = zeilenPreis(l);
    let anteil = 0;
    if (rabatt > 0 && summe > 0) {
      anteil = i === lines.length - 1 ? cent(rabatt - verteilt) : cent(rabatt * preis / summe);
      verteilt = cent(verteilt + anteil);
    }
    let basis = Math.max(0, cent(preis - anteil));
    if (netto) basis = cent(basis / (1 + satz / 100));
    let ziel = null, art = null;
    const owner = l?.galerie && typeof l.galerie === 'object' ? l.galerie.ownerUserId : null;
    const g = owner ? empfaenger(owner, 'galerie') : null;
    if (g && !selbst(g)) { ziel = g; art = 'galerie'; }
    else if (linkId) {
      const e = empfaenger(linkId, 'link');
      if (e && !selbst(e)) { ziel = e; art = 'link'; }
    }
    if (!ziel) return;
    const prozent = eigenerSatz(ziel.prozent) ?? (art === 'galerie' ? eigenerSatz(prozentGalerie) ?? 0 : eigenerSatz(prozentLink) ?? 0);
    const betrag = Math.max(0, cent(basis * prozent / 100));
    if (!(betrag > 0)) return;
    // code: Empfehlungscode der Empfängerin zum Zeitpunkt der Bestellung — Nachweis für eine Auszahlung nach dem Löschen ihres Kontos (§ 5)
    out.push({ zeile: i, userId: ziel.userId, ...(codeNorm(ziel.code) ? { code: codeNorm(ziel.code) } : {}), art, prozent, basis, betrag, halteTage: halte });
  });
  return out;
}
/** Zeitpunkt des Versands: shippedAt, sonst der erste Statuswechsel auf „versendet“/„abgeschlossen“ in der Historie */
export function versandZeit(order) {
  if (order?.shippedAt && Number.isFinite(Date.parse(order.shippedAt))) return order.shippedAt;
  const h = (Array.isArray(order?.history) ? order.history : []).find((x) => x && (x.status === 'versendet' || x.status === 'abgeschlossen') && Number.isFinite(Date.parse(x.at)));
  if (h) return h.at;
  return ['versendet', 'abgeschlossen'].includes(order?.status) ? (order.completedAt || order.createdAt || null) : null;
}
/**
 * Status einer gespeicherten Provision, abgeleitet aus der Bestellung → { status, betrag (wirksam), entfallen, frei? (ISO, ab wann
 * auszahlbar) }.
 *   entfällt: storniert, oder eine erledigte Gutschrift/Erstattung (Reklamation, kein Nachdruck) deckt den Preis der Vasen
 *             (warenwertVon: nach Set-Rabatt und Gutschein, ohne Versand — wie die Grundlage); eine Teilgutschrift mindert die Provision im Verhältnis
 *             Gutschrift ÷ Preis der Vasen (eine Gutschrift zählt zuerst gegen die Vasen, höchstens bis zu deren Preis)
 *   vorgemerkt: abgeschlossen, aber noch nicht bezahlt oder noch nicht versendet
 *   wartet: versendet und bezahlt, Haltefrist (ab Versand) läuft noch — es gilt die beim Abschluss festgehaltene Haltefrist
 *           (p.halteTage); nur ältere Einträge ohne sie nehmen die aktuelle Einstellung (opts.halteTage)
 *   auszahlbar: Haltefrist vorbei
 */
export function provisionStatus(order, p, { halteTage = EMPFEHLUNG_STANDARD.halteTage, now = Date.now() } = {}) {
  const voll = betragOk(p?.betrag);
  if (!order || order.status === 'storniert') return { status: 'entfaellt', betrag: 0, entfallen: voll };
  let faktor = 1;
  const r = order.reklamation;
  if (r && typeof r === 'object' && r.status === 'erledigt' && r.art !== 'nachdruck' && Number(r.betrag) > 0) {
    const { warenwert } = warenwertVon(order);
    // ohne Positionen (unvollständige Daten): Bezug wie früher der Rechnungsbetrag samt Guthaben
    const bezug = warenwert > 0 ? warenwert : (Number(order.total) || 0) + (order.coupon?.guthaben === true ? Number(order.coupon.off) || 0 : 0);
    faktor = bezug > 0 ? Math.max(0, 1 - Math.min(Number(r.betrag), bezug) / bezug) : 0;
  }
  const betrag = faktor >= 1 ? voll : Math.max(0, cent(voll * faktor));
  const entfallen = cent(voll - betrag);
  if (!(betrag > 0)) return { status: 'entfaellt', betrag: 0, entfallen: voll };
  const bezahlt = order.paymentStatus === 'bezahlt' || !(Number(order.total) > 0);
  const vz = versandZeit(order);
  if (!vz || !bezahlt) return { status: 'vorgemerkt', betrag, entfallen };
  const halte = halteTageOk(p?.halteTage) ?? Math.max(0, Number(halteTage) || 0);
  const frei = Date.parse(vz) + halte * TAG_MS;
  if (now < frei) return { status: 'wartet', betrag, entfallen, frei: new Date(frei).toISOString() };
  return { status: 'auszahlbar', betrag, entfallen };
}
/**
 * Summen eines Teilnehmers über alle Bestellungen und Auszahlungen →
 *   { bestellungen, vorgemerkt, wartet, auszahlbar, entfaellt, angefordert, ausgezahlt, verfuegbar, naechsteFreigabe }
 * verfuegbar = auszahlbar − angefordert − ausgezahlt (nie negativ; entfällt eine schon ausgezahlte Provision nachträglich, wird sie mit
 * künftigen verrechnet). opts wie provisionStatus.
 */
export function teilnehmerSummen(userId, orders, auszahlungen, { halteTage, now = Date.now() } = {}) {
  const s = { bestellungen: 0, vorgemerkt: 0, wartet: 0, auszahlbar: 0, entfaellt: 0, angefordert: 0, ausgezahlt: 0, verfuegbar: 0, naechsteFreigabe: null };
  for (const o of Array.isArray(orders) ? orders : []) {
    const eigene = (Array.isArray(o?.provisionen) ? o.provisionen : []).filter((p) => p && p.userId === userId);
    if (!eigene.length) continue;
    s.bestellungen++;
    for (const p of eigene) {
      const st = provisionStatus(o, p, { halteTage, now });
      s[st.status] = cent(s[st.status] + st.betrag);
      s.entfaellt = cent(s.entfaellt + st.entfallen);
      if (st.frei && (!s.naechsteFreigabe || st.frei < s.naechsteFreigabe)) s.naechsteFreigabe = st.frei;
    }
  }
  for (const a of Array.isArray(auszahlungen) ? auszahlungen : []) {
    if (!a || a.userId !== userId) continue;
    if (a.status === 'offen') s.angefordert = cent(s.angefordert + betragOk(a.betrag));
    else if (a.status === 'ausgezahlt') s.ausgezahlt = cent(s.ausgezahlt + betragOk(a.betrag));
  }
  s.verfuegbar = Math.max(0, cent(s.auszahlbar - s.angefordert - s.ausgezahlt));
  return s;
}

// ---------------------------------------------------------------------------
// Auszahlungsdaten: Prüfen und Maskieren
// ---------------------------------------------------------------------------
/** IBAN maskiert „DE•• •••• •••• •••• 3000“ (Länderkennung und letzte vier Zeichen) */
export function maskIban(iban) {
  const c = String(iban || '').replace(/\s+/g, '').toUpperCase();
  if (c.length < 8) return c ? '••••' : '';
  return `${c.slice(0, 2)}•• •••• •••• ${c.slice(-4)}`;
}
/** E-Mail-Adresse maskiert „an•••@example.de“ */
export function maskEmail(mail) {
  const s = String(mail || '').trim();
  const at = s.lastIndexOf('@');
  if (at < 1) return s ? '•••' : '';
  return `${s.slice(0, Math.min(2, at))}•••${s.slice(at)}`;
}
/** Ziel einer Auszahlung für die Anzeige im Konto (nie im Klartext) */
export const zielMaskiert = (art, ziel) => (art === 'ueberweisung' ? maskIban(ziel) : art === 'paypal' ? maskEmail(ziel) : '');
/** IBAN-Prüfziffer (ISO 13616, mod 97) */
export function ibanGueltig(iban) {
  const c = String(iban || '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(c)) return false;
  const umgestellt = c.slice(4) + c.slice(0, 4);
  let rest = 0;
  for (const ch of umgestellt) {
    const v = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of v) rest = (rest * 10 + Number(d)) % 97;
  }
  return rest === 1;
}
/** IBAN gruppiert „DE89 3704 …“ */
export const ibanGruppiert = (iban) => String(iban || '').replace(/\s+/g, '').toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');

// ---------------------------------------------------------------------------
// CSV der Auszahlungen (Admin) — Formel-Injection abgefangen wie beim Bestell-Export
// ---------------------------------------------------------------------------
export function auszahlungenCsv(liste, { teilnehmer = () => null, datum = (iso) => iso || '' } = {}) {
  const zelle = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
  const eur = (v) => betragOk(v).toFixed(2).replace('.', ',');
  const kopf = ['Auszahlung', 'Angefordert am', 'Konto', 'E-Mail', 'Code', 'Betrag', 'Gewünschte Art', 'Status', 'Ausgezahlt am', 'Ausgezahlt als', 'Guthaben-Code', 'Ziel (maskiert)', 'Notiz', 'Erledigt von'];
  const zeilen = [kopf.join(';')];
  for (const a of Array.isArray(liste) ? liste : []) {
    const t = teilnehmer(a.userId) || {};
    zeilen.push([
      zelle(a.id), zelle(datum(a.at)), zelle(t.name || '(Konto gelöscht)'), zelle(t.email || ''), zelle(a.code || t.code || ''), zelle(eur(a.betrag)),
      zelle(AUSZAHLUNG_ARTEN[auszahlungsArt(a.art)] || ''), zelle(Object.hasOwn(AUSZAHLUNG_STATUS, a.status) ? AUSZAHLUNG_STATUS[a.status] : ''), zelle(datum(a.ausgezahltAt)),
      zelle(AUSZAHLUNG_ARTEN[auszahlungsArt(a.ausgezahltArt)] || ''), zelle(a.guthabenCode || ''), zelle(a.zielMaskiert || ''), zelle(a.notiz || ''),
      zelle(a.erledigtVon || a.angelegtVon || ''),   // Admin-Benutzer, der die Auszahlung erledigt (bzw. angelegt) hat
    ].join(';'));
  }
  return `﻿${zeilen.join('\n')}`;
}
