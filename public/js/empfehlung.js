// formsam — Empfehlungsprogramm „Empfehlen & verdienen“ im Shop (Server: Abschnitt „Empfehlungsprogramm“ in server.js, lib/empfehlung.js)
// Zwei Stufen: Wer mitmacht, bekommt Provision auf eigene Galerie-Entwürfe. Einen persönlichen Link /?ref=CODE und denselben Code für das
// Gutscheinfeld der Kasse haben nur Personen, die der Inhaber freischaltet (oder alle Teilnehmenden, solange „Link für alle“ an ist) —
// freigeschaltete Codes können Bestellenden einen Rabatt geben (wie ein %-Gutschein, nur auf die Vasen).
//   • ?ref=CODE auf jeder Shop-Seite (/, /?d=…, /?l=… — alles, was index.html lädt) → Code prüfen (GET /api/empfehlung/<CODE>: nur
//     gültig, Anzeigename, Rabatt für Bestellende, mit Aktion kombinierbar) und mit dem Warenkorb im Browser merken (localStorage
//     ovju-empfehlung = { code, alias, at, geprueft?, vorlaeufig?, rabatt?, mitAktion?, quelle?: 'link'|'code', rabattWeg? }, höchstens
//     30 Tage; ein später geöffneter anderer Code ersetzt ihn), danach verschwindet ?ref aus der Adresse (history.replaceState).
//     Antwortet der Server nicht (Bremse, Netz), wird der Code vorläufig gemerkt — die Kasse prüft ihn ohnehin. Einen gemerkten Code prüft
//     der Browser beim Laden höchstens einmal am Tag nach — einen Eintrag von vor den Partner-Codes (ohne rabatt) einmal sofort — und
//     beim Öffnen von Warenkorb bzw. Kasse, wenn die letzte Prüfung länger als 10 Minuten her ist (kein Rabattversprechen für einen
//     Code, der inzwischen geändert, beendet oder gesperrt ist). Keine Klickzählung.
//   • Kasse (js/cart.js): empfehlungRabattCode() → Code mit Rabatt, den die Kasse ins leere Gutscheinfeld setzt (nicht, wenn ihn die
//     Person entfernt hat: rabattEntfernt); ein im Gutscheinfeld getippter Partner-Code wird über empfehlungAusCode() gemerkt (quelle
//     'code', ersetzt einen anderen gemerkten Code). cart.js meldet Gutschein-Wechsel per Ereignis ovju:gutschein { code, partner };
//     „entfernen“ an „Empfohlen von …“ meldet ovju:empfehlung-weg (die Kasse nimmt einen Partner-Gutschein dann mit heraus).
//   • „Empfohlen von <Anzeigename>“ mit „entfernen“ in Warenkorb (#cart-empfehlung) und Kasse (#co-empfehlung) — je nach Rabatt und
//     danach, ob eine laufende Aktion den Warenkorb schon günstiger macht (cart.js meldet das über empfehlungAktionImKorb). Ohne
//     Anzeigenamen (die Person hat den Teilnahmebedingungen noch nicht zugestimmt — der Server nennt ihn dann nicht) steht nur der Code.
//   • empfehlungFuerKasse() → Code für /api/checkout (cart.js kassenDaten → empfehlung), empfehlungQuelleFuerKasse() → 'code', wenn er
//     getippt war; der Server prüft ihn erneut
//   • Abschnitt „Mit formsam Geld verdienen“ auf der Startseite (#geld-verdienen, nur bei laufendem Programm, Sätze aus /api/pricing;
//     index.html enthält die Entwürfe-Fassung, bei „Link für alle“ setzt geldAbschnitt die Link-Fassung ein, bevor er sichtbar wird)
//   • Teilen-Links der Galerie ohne eigenes ?ref: empfehlungAusLink(code) übernimmt den Code des Erstellers (js/galerie.js)
//   • Abschnitt „🤝 Empfehlen & verdienen“ im Konto-Dialog (#acc-empfehlung) in drei Stufen: nicht dabei (mitmachen) · dabei ohne Link
//     (nur Galerie-Entwürfe) · mit Link und Code (Kopieren/Teilen, Rabatt, Zustimmung zu den Bedingungen vor der ersten Auszahlung);
//     dazu Beträge je Status, Auszahlung anfordern, Teilnahme beenden (GET/POST /api/auth/empfehlung…); Hinweis auf offene Provision im
//     Lösch-Formular (#acc-del-empf)
// Ist das Programm aus (/api/pricing → empfehlung false), gibt es weder Hinweis noch ?ref-Verarbeitung; den Konto-Abschnitt sehen dann
// nur noch Teilnehmer mit Provisionen oder Auszahlungen (verkürzt: Beträge, Auszahlung anfordern).
// Alle Texte vom Server (Anzeigename, Fehlermeldungen) kommen nur maskiert ins HTML.
import { getAuthHeaders, getUser } from './auth.js';
import { getPricing } from './pricing.js';
import { showToast } from './mobile.js';

const LS_KEY = 'ovju-empfehlung';
const REF_TAGE = 30;
const NACHPRUEFEN_MS = 864e5;   // gemerkten Code beim Laden höchstens einmal am Tag beim Server nachprüfen (Bremse der Prüfroute schonen)
const NACHPRUEFEN_KORB_MS = 10 * 6e4;   // … beim Öffnen von Warenkorb/Kasse, wenn die letzte Prüfung länger als 10 Minuten her ist
// Codes wie lib/empfehlung.js codeNorm: 4–20 Zeichen A–Z/0–9 (eigene Codes des Inhabers wie „MIA10“ und die zufälligen „7DY6VTW“)
const CODE_RE = /^[A-Z0-9]{4,20}$/;
const ZUFALL_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{7}$/;   // Zufallscode (lib/empfehlung.js CODE_ZEICHEN, 7 Zeichen)
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Teilen-Symbol wie js/designcode.js TEILEN_ICON (#ss-i-teilen in index.html) — hier ohne Import (Galerie importiert dieses Modul) */
const TEILEN_ICON = '<svg class="teilen-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#ss-i-teilen"/></svg>';
const euro = (v) => (Number(v) || 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const prozent = (v) => `${(Number(v) || 0).toLocaleString('de-DE', { maximumFractionDigits: 2 })} %`;
/** Satz fett für die Texte unten */
const pzB = (v) => `<b>${esc(prozent(v))}</b>`;
/** Gleicher Satz für Link/Code und Galerie (auf Hundertstel)? Dann nennen Konto und Startseite ihn nur einmal statt „10 % … 10 % …“
 *  (wie lib/empfehlung.js gleicherSatz — ein eigener Satz gilt immer für beides) */
const gleicherSatz = (a, b) => Math.round((Number(a) || 0) * 100) === Math.round((Number(b) || 0) * 100);
/** „Du bekommst … vom Preis der Vasen …“ mit persönlichem Link — derselbe Wortlaut wie die Mail (lib/empfehlung.js provisionSatz) */
function provisionSatz({ link, galerie, nachRabatt = false }) {
  const r = nachRabatt ? ' (nach dem Rabatt)' : '';
  return gleicherSatz(link, galerie)
    ? `Du bekommst ${pzB(link)} vom Preis der Vasen – für jede Bestellung über deinen Link oder Code${r} ebenso wie für jede bestellte Vase deiner Galerie-Entwürfe, jeweils ohne Versand.`
    : `Du bekommst ${pzB(link)} vom Preis der Vasen jeder Bestellung über deinen Link oder Code${r} und ${pzB(galerie)} für jede bestellte Vase deiner Galerie-Entwürfe – jeweils ohne Versand.`;
}
const datum = (iso) => (iso ? new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
/** Code lesbar wie lib/empfehlung.js codeLesbar: Zufallscode „7DY-6VTW“, alles andere (eigene Codes wie „MIA10“) unverändert */
const codeLesbar = (c) => { const s = String(c || ''); return ZUFALL_RE.test(s) ? `${s.slice(0, 3)}-${s.slice(3)}` : s; };
/** Eingabe (Link, Kasse) → Normalform oder '' — Groß-/Kleinschreibung, Leerzeichen und Bindestriche zählen nicht */
const codeNorm = (roh) => { const s = String(roh ?? '').slice(0, 60).toUpperCase().replace(/[\s-]+/g, ''); return CODE_RE.test(s) ? s : ''; };
/** Rabatt aus einer Antwort: Zahl 0–50, sonst 0 */
const rabattVon = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 && n <= 50 ? n : 0; };
/** Programm an? Erst mit geladenen Preisen bekannt (/api/pricing → empfehlung; ältere Server ohne Feld: aus) */
const programmAn = () => getPricing()?.empfehlung === true;

// ---------------------------------------------------------------------------
// Gemerkter Code (Browser)
// ---------------------------------------------------------------------------
function gemerkt() {
  try {
    const v = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (v && typeof v === 'object' && CODE_RE.test(String(v.code || '')) && Date.now() - Date.parse(v.at) < REF_TAGE * 864e5) return v;
    if (v !== null) localStorage.removeItem(LS_KEY);   // abgelaufen oder unlesbar
  } catch { /* Speicher gesperrt */ }
  return null;
}
function merken(v) {
  try { if (v) localStorage.setItem(LS_KEY, JSON.stringify(v)); else localStorage.removeItem(LS_KEY); } catch { /* Speicher gesperrt */ }
  hinweiseZeigen();
}
/** Code für die Kasse (oder null) — nur, solange das Programm an und der Code nicht abgelaufen ist */
export function empfehlungFuerKasse() {
  const r = programmAn() ? gemerkt() : null;
  return r ? r.code : null;
}
/** 'code', wenn der gemerkte Code im Gutscheinfeld getippt war (Rabatt 0 bzw. nicht mit der Aktion kombinierbar) — sonst undefined */
export function empfehlungQuelleFuerKasse() {
  const r = programmAn() ? gemerkt() : null;
  return r?.quelle === 'code' ? 'code' : undefined;
}
/**
 * Code mit Rabatt für Bestellende, den die Kasse von selbst ins (leere) Gutscheinfeld setzt — oder null: kein gemerkter Code, ohne
 * Rabatt, nur vorläufig gemerkt (Rabatt unbekannt) oder von der Person in der Kasse entfernt (rabattWeg)
 */
export function empfehlungRabattCode() {
  const r = programmAn() ? gemerkt() : null;
  return r && !r.vorlaeufig && !r.rabattWeg && rabattVon(r.rabatt) > 0 ? r.code : null;
}
/**
 * Partner-Code aus dem Gutscheinfeld der Kasse merken (vom Server bestätigt: /api/quote → empfehlung) — ersetzt einen anderen gemerkten
 * Code (zuletzt bewusst eingegeben). Derselbe Code wie der gemerkte behält dessen Herkunft: über den Link gekommen bleibt 'link', getippt
 * bleibt 'code' — auch wenn die Kasse ihn später von selbst wieder einsetzt (quelle 'link' beim Auto-Einsetzen ändert das nicht; sonst
 * nähme „entfernen“ die getippte Empfehlung nicht mehr mit). Getippt hebt ein früheres „entfernt“ auf.
 */
export function empfehlungAusCode({ code, alias, rabatt, mitAktion, quelle = 'code' } = {}) {
  const c = codeNorm(code);
  if (!c) return;
  const g = gemerkt();
  const jetzt = new Date().toISOString();
  const gleich = g && g.code === c;
  merken({ code: c, alias: String(alias || '').slice(0, 60), at: gleich ? g.at : jetzt, geprueft: jetzt, rabatt: rabattVon(rabatt), mitAktion: mitAktion === true,
    quelle: gleich ? (g.quelle === 'code' ? 'code' : 'link') : (quelle === 'link' ? 'link' : 'code') });
}
/**
 * Die Person hat den Rabatt-Code in der Kasse entfernt („✕ entfernen“, Feld geleert, anderen Gutschein eingelöst): nicht wieder von selbst
 * einsetzen. War die Empfehlung nur über den getippten Code gemerkt (quelle 'code'), ist sie damit auch weg; über den Link bleibt sie.
 */
export function rabattEntfernt(code) {
  const g = gemerkt();
  const c = codeNorm(code);
  if (!g || !c || g.code !== c) return;
  if (g.quelle === 'code') merken(null);
  else if (!g.rabattWeg) merken({ ...g, rabattWeg: true });
}
/** Gemerkten Code vergessen (z. B. der eigene Code der angemeldeten Person, Server: „dein eigener Empfehlungscode“) */
export function empfehlungVergessen(code) {
  const g = gemerkt();
  if (g && (!code || g.code === codeNorm(code))) merken(null);
}

/** Code beim Server prüfen → { gueltig, alias, code, rabatt, mitAktion } | null (keine Antwort, Bremse 429, Netz) */
async function pruefen(code) {
  try {
    const res = await fetch(`/api/empfehlung/${encodeURIComponent(code)}`, { headers: getAuthHeaders() });
    if (!res.ok) return null;
    const j = await res.json().catch(() => null);
    return j && typeof j.gueltig === 'boolean' ? j : null;
  } catch { return null; }
}
/** Felder einer gültigen Prüfantwort für den gemerkten Eintrag */
const ausPruefung = (j, code) => ({ code: CODE_RE.test(String(j.code || '')) ? j.code : code, alias: String(j.alias || '').slice(0, 60), rabatt: rabattVon(j.rabatt), mitAktion: j.mitAktion === true });
/** ?ref aus der Adresse entfernen, ohne die übrigen Angaben (?d=, #…) anzufassen */
function refAusAdresse() {
  try {
    const u = new URL(location.href);
    if (!u.searchParams.has('ref')) return;
    u.searchParams.delete('ref');
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
  } catch { /* alte Browser */ }
}
/** Offener modaler Dialog (z. B. der Entwurf aus dem Teilen-Link): liegt in der obersten Ebene, ein Toast wäre darunter unsichtbar */
function offenerDialog() {
  for (const d of document.querySelectorAll('dialog[open]')) {
    try { if (d.matches(':modal')) return d; } catch { return d; }   // Browser ohne :modal → vorsichtshalber als modal
  }
  return null;
}
/**
 * „🤝 Empfohlen von …“ kurz als Toast — aber nicht unter einem offenen Dialog: dann erst nach dem Schließen. Öffnet sich ein Dialog,
 * während der Hinweis steht (der Entwurf aus dem Teilen-Link lädt erst nach der Prüfung), kommt er danach noch einmal (insgesamt höchstens dreimal).
 * Kein Rabattversprechen im Toast (der Rabatt kann an einer Aktion scheitern) — den nennen Warenkorb und Kasse.
 */
function ankunftHinweis(text, versuche = 3) {
  const nachSchliessen = (d) => { if (versuche > 1) d.addEventListener('close', () => setTimeout(() => ankunftHinweis(text, versuche - 1), 400), { once: true }); };
  setTimeout(() => {
    const d = offenerDialog();
    if (d) return nachSchliessen(d);
    showToast(text, 3600);
    if (typeof MutationObserver !== 'function') return;
    const mo = new MutationObserver(() => { const m = offenerDialog(); if (m) { mo.disconnect(); clearTimeout(t); nachSchliessen(m); } });
    mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
    const t = setTimeout(() => mo.disconnect(), 3600);
  }, versuche === 3 ? 1200 : 0);
}
/** Code aus einem Link übernehmen (?ref, Teilen-Link eines Galerie-Entwurfs): prüfen, merken, kurz „Empfohlen von …“ zeigen */
async function codeUebernehmen(roh) {
  const code = codeNorm(roh);
  if (!code) return false;
  let erfolg = false;
  const j = await pruefen(code);
  const jetzt = new Date().toISOString();
  if (j?.gueltig) {
    const w = ausPruefung(j, code);
    // neue Ankunft über einen Link: ein früher entfernter Rabatt-Code darf wieder ins Feld (bewusst noch einmal geöffnet)
    merken({ ...w, at: jetzt, geprueft: jetzt, quelle: 'link' });
    erfolg = true;
    // kurz (auf dem Handy ist der Hinweis einzeilig) — „entfernen“ und ein Rabatt stehen in Warenkorb und Kasse
    ankunftHinweis(w.alias ? `🤝 Empfohlen von ${w.alias}` : `🤝 Empfehlungscode ${codeLesbar(w.code)}`);
  } else if (!j) {
    // keine Antwort (Bremse hinter einer gemeinsamen Mobilfunk-IP, Netz weg): vorläufig merken — der nächste Seitenaufruf prüft
    // nach, und die Kasse prüft den Code beim Bestellen ohnehin selbst
    merken({ code, alias: '', at: jetzt, vorlaeufig: true, quelle: 'link' });
    erfolg = true;   // vorläufig gemerkt (die Kasse prüft ihn) — zählt wie angenommen
  }
  return erfolg;
}
/**
 * Teilen-Link eines Galerie-Entwurfs bzw. einer Ersteller-Seite ohne eigenes ?ref (/?entwurf=<id>, /?von=<Kennung>): js/galerie.js gibt
 * den Empfehlungscode des Erstellers weiter (vom Server nur, wenn sein persönlicher Link gilt) — dieselbe Prüfung und Speicherung wie ?ref.
 * Ein ?ref in der Adresse geht vor (start() hat ihn schon übernommen).
 */
let startFertig = null;    // Promise → true, wenn ein ?ref aus der Adresse gültig war und gemerkt ist (start())
export async function empfehlungAusLink(code) {
  if (!code) return;
  for (let i = 0; i < 600 && !getPricing(); i++) await new Promise((r) => setTimeout(r, 50));
  if (!programmAn()) return;
  for (let i = 0; i < 100 && !startFertig; i++) await new Promise((r) => setTimeout(r, 50));
  if (await startFertig) return;   // ein gültiger ?ref in der Adresse geht vor
  const g = gemerkt();
  if (g && g.code === codeNorm(code) && g.geprueft) return;   // schon gemerkt (Seite neu geladen) — kein zweiter Hinweis
  await codeUebernehmen(code);
}
/**
 * Start: ?ref verarbeiten, sonst einen gemerkten Code nachprüfen (beendet/gesperrt → weg; höchstens einmal am Tag — ein Eintrag von vor
 * den Partner-Codes ohne rabatt sofort, damit die Kasse einen Rabatt kennt)
 */
async function start() {
  const roh = new URLSearchParams(location.search).get('ref');
  if (roh !== null) {
    refAusAdresse();
    return codeUebernehmen(roh);
  }
  return nachpruefen(NACHPRUEFEN_MS);
}
/**
 * Gemerkten Code beim Server nachprüfen, wenn die letzte Prüfung länger als abstandMs her ist (vorläufig gemerkt bzw. ohne rabatt: immer)
 * — ungültig (geändert, Freischaltung beendet, gesperrt, Programm aus) → vergessen; gültig → Anzeigename, Rabatt und Aktion aktualisiert.
 * Keine Antwort: bleibt wie gemerkt. Läuft höchstens einmal gleichzeitig.
 */
let pruefLauf = null;
function nachpruefen(abstandMs) {
  if (pruefLauf) return pruefLauf;
  const r = programmAn() ? gemerkt() : null;
  if (!r) return Promise.resolve();
  const faellig = r.vorlaeufig || typeof r.rabatt !== 'number' || !(Date.now() - Date.parse(r.geprueft || '') < abstandMs);
  if (!faellig) return Promise.resolve();
  pruefLauf = (async () => {
    const j = await pruefen(r.code);
    if (!j) return;   // keine Antwort: bleibt wie gemerkt, nächster Versuch beim nächsten Aufruf
    const jetzt = gemerkt();
    if (!jetzt || jetzt.code !== r.code) return;   // inzwischen ein anderer Code (Link geöffnet, in der Kasse getippt)
    if (!j.gueltig) { merken(null); return; }
    const { vorlaeufig, ...rest } = jetzt;
    const w = ausPruefung(j, r.code);
    // höherer Rabatt als beim Merken: ein früheres „entfernt“ gilt für den alten Betrag — trotzdem nicht wieder von selbst einsetzen
    merken({ ...rest, ...w, code: r.code, quelle: jetzt.quelle === 'code' ? 'code' : 'link', geprueft: new Date().toISOString() });
  })().finally(() => { pruefLauf = null; hinweiseZeigen(); });
  return pruefLauf;
}

// ---------------------------------------------------------------------------
// „Empfohlen von …“ in Warenkorb und Kasse
// ---------------------------------------------------------------------------
let partnerImFeld = null;   // Code des Partner-Gutscheins, den die Kasse gerade eingelöst hat (Ereignis ovju:gutschein aus cart.js)
window.addEventListener('ovju:gutschein', (e) => {
  partnerImFeld = e.detail?.partner && e.detail.code ? String(e.detail.code) : null;
  hinweiseZeigen();
});
let aktionImKorb = false;   // spart eine laufende Aktion im Warenkorb gerade etwas? (cart.js renderCart → empfehlungAktionImKorb)
/**
 * cart.js meldet nach jedem Zeichnen des Warenkorbs, ob eine laufende Aktion darin etwas spart — dann gibt es den Rabatt eines nicht
 * kombinierbaren Partner-Codes nicht (wie der Server: computeTotals), und der Warenkorb sagt das gleich, statt ihn zu versprechen
 */
export function empfehlungAktionImKorb(spart) {
  const neu = spart === true;
  if (neu === aktionImKorb) return;
  aktionImKorb = neu;
  hinweiseZeigen();
}
function hinweiseZeigen() {
  const r = programmAn() ? gemerkt() : null;
  const weg = '<button type="button" class="linkbtn" data-empf-weg title="Empfehlung entfernen">entfernen</button>';
  // Ohne Anzeigenamen (Person hat noch nicht zugestimmt bzw. ältere Antwort) nur der Code — der steht dann schon vorn
  const codeB = r ? `<b>${esc(codeLesbar(r.code))}</b>` : '';
  const wer = r?.vorlaeufig ? '🤝 Empfehlungslink gemerkt' : r?.alias ? `🤝 Empfohlen von <b>${esc(r.alias)}</b>` : `🤝 Empfohlen über den Code ${codeB}`;
  const mitCode = !!r && !r.vorlaeufig && !r.alias;   // Code steht schon in „wer“
  const rabatt = r && !r.vorlaeufig ? rabattVon(r.rabatt) : 0;
  const imFeld = !!r && !!partnerImFeld && partnerImFeld === r.code;
  for (const [el, kasse] of [[$('#cart-empfehlung'), false], [$('#co-empfehlung'), true]]) {
    if (!el) continue;   // ältere index.html
    el.hidden = !r;
    if (!r) { el.innerHTML = ''; continue; }
    let text;
    if (imFeld) text = mitCode ? `${wer}.` : `${wer} (Code ${codeB}).`;   // der Code steht als Gutschein in der Kasse — der Preis ändert sich (Abzug oben)
    else if (rabatt > 0 && !r.rabattWeg && !kasse && pruefLauf) text = `${wer}.`;   // Nachprüfung läuft: Rabatt erst nach der Antwort versprechen
    else if (rabatt > 0 && !r.rabattWeg && !kasse) {
      const code = mitCode ? 'damit' : `mit dem Code ${codeB}`;
      text = aktionImKorb && !r.mitAktion
        ? `${wer} – den Rabatt ${mitCode ? 'über diesen Code' : `über den Code ${codeB}`} gibt es nicht zusammen mit der laufenden Aktion, die deinen Warenkorb schon günstiger macht.`
        : `${wer} – ${code} bekommst du in der Kasse ${esc(prozent(rabatt))} Rabatt auf deine Vasen${r.mitAktion ? '' : ' (nicht zusammen mit einer Aktion)'}.`;
    } else text = `${wer} – am Preis ändert das nichts.`;
    el.innerHTML = `${text} ${weg}`;
  }
}
document.addEventListener('click', (e) => {
  if (!e.target.closest?.('[data-empf-weg]')) return;
  const mitCode = !!partnerImFeld && partnerImFeld === gemerkt()?.code;
  merken(null);
  // Partner-Gutschein in der Kasse gehört zur Empfehlung → die Kasse nimmt ihn mit heraus (cart.js)
  if (mitCode) window.dispatchEvent(new CustomEvent('ovju:empfehlung-weg'));
  showToast(mitCode ? 'Empfehlung entfernt – der Code ist damit auch weg.' : 'Empfehlung entfernt.');
});
// Warenkorb und Kasse öffnen sich per showModal → beim Öffnen frisch zeigen (Programm und Ablauf können sich geändert haben) und den
// gemerkten Code nachprüfen, wenn die letzte Prüfung länger als 10 Minuten her ist (geändert, beendet, gesperrt → kein Rabattversprechen)
for (const id of ['cart-modal', 'checkout-modal', 'account-modal']) {
  const d = document.getElementById(id);
  if (!d) continue;
  new MutationObserver(() => {
    if (!d.open) return;
    if (id === 'account-modal') return kontoLaden();
    nachpruefen(NACHPRUEFEN_KORB_MS).catch(() => {});   // zuerst: eine fällige Nachprüfung läuft dann schon (kein kurzes Rabattversprechen)
    hinweiseZeigen();
  }).observe(d, { attributes: true, attributeFilter: ['open'] });
}

// ---------------------------------------------------------------------------
// Konto-Dialog: „Empfehlen & verdienen“
// ---------------------------------------------------------------------------
let stand = null;          // letzte Antwort von /api/auth/empfehlung
let meldung = '';          // Rückmeldung unter dem Abschnitt
let meldungOk = false;     // Rückmeldung ist eine Bestätigung (grün wie „Gutschein eingelöst“), sonst ein Hinweis/Fehler (Warnfarbe)
let auszahlungOffen = false, endeFragen = false;
async function kontoApi(pfad, body) {
  try {
    const res = await fetch(pfad, body === undefined ? { headers: getAuthHeaders() }
      : { method: 'POST', headers: { 'Content-Type': 'application/json', ...getAuthHeaders() }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => null);
    if (j && typeof j.ok === 'boolean') return j.ok ? j : { ok: false, error: j.error || 'Das hat gerade nicht geklappt.', feld: j.feld, code: j.code };
    return { ok: false, error: res.status === 404 ? 'Diese Funktion gibt es gerade nicht – bitte lade die Seite neu.' : 'Das hat gerade nicht geklappt – bitte später noch einmal versuchen.' };
  } catch { return { ok: false, error: 'Keine Verbindung zum Shop – bitte Internetverbindung prüfen.' }; }
}
/** Pausiertes Programm: den Abschnitt sieht nur, wer noch Provision hat oder Auszahlungen (verdiente Provisionen bleiben auszahlbar) */
const hatGeld = (r) => !!r?.teilnahme && (r.auszahlungen?.length > 0 || geldOffen(r.summen));
async function kontoLaden() {
  const box = $('#acc-empfehlung');
  if (!box) return;
  if (!getUser()) { box.hidden = true; loeschHinweis(null); return; }
  // auch bei pausiertem Programm fragen (getPricing()?.empfehlung false): Teilnehmer kommen weiter an ihre Provision
  const r = await kontoApi('/api/auth/empfehlung');
  loeschHinweis(r.ok ? r : null);
  if (!r.ok || !r.programm || (!r.programm.aktiv && !hatGeld(r))) { box.hidden = true; return; }
  stand = r;
  kontoZeigen();
}
/**
 * Hinweis im Formular „Konto löschen“ (#acc-del-empf, index.html), solange noch Provision offen ist: vorher Auszahlung anfordern —
 * danach geht es nur noch auf Nachricht (mit dem eigenen Code bzw. der Kennung als Nachweis, /mitmachen § 5).
 */
function loeschHinweis(r) {
  const el = $('#acc-del-empf');
  if (!el) return;   // ältere index.html
  const s = r?.teilnahme ? r.summen : null;
  const offen = s ? (Number(s.vorgemerkt) || 0) + (Number(s.wartet) || 0) + (Number(s.verfuegbar) || 0) + (Number(s.angefordert) || 0) : 0;
  el.hidden = !(offen > 0);
  if (!(offen > 0)) { el.textContent = ''; return; }
  const t = r.teilnahme;
  // Mit persönlichem Link: „dein Code MIA10“ — sonst die interne Kennung der Teilnahme (kein Link, den man teilen könnte)
  const code = t.linkOk && t.codeAnzeige ? ` Notier dir dafür deinen Code ${t.codeAnzeige}.` : t.kennung ? ` Notier dir dafür deine Kennung ${codeLesbar(t.kennung)}.` : '';
  // Anfordern geht nur, wenn eine Auszahlung gerade möglich ist (Mindestbetrag erreicht, keine offene) — sonst ehrlich: lieber später löschen
  const rat = r.auszahlung?.offen ? 'Deine Auszahlung ist schon angefordert – sie wird auch nach dem Löschen erledigt.'
    : r.auszahlung?.moeglich ? 'Fordere die Auszahlung bitte vor dem Löschen an – danach zahlen wir dir Provisionen nur noch auf deine Nachricht hin aus.'
      : `Noch nicht auszahlbar – am besten löschst du dein Konto erst nach der Auszahlung; sonst schreib uns später mit deine${t.linkOk && t.codeAnzeige ? 'm Code' : 'r Kennung'}.`;
  el.textContent = `🤝 Im Empfehlungsprogramm hast du noch ${euro(offen)} Provision offen${s.verfuegbar > 0 ? ` (davon ${euro(s.verfuegbar)} auszahlbar)` : ''}. ${rat}${code}`;
}
function zahlenHTML(s, { link = false } = {}) {
  const zeilen = [
    [link ? 'Bestellungen über dich' : 'Bestellungen deiner Entwürfe', String(s.bestellungen || 0)],
    ['Vorgemerkt', euro(s.vorgemerkt), 'bis die Bestellung bezahlt und versendet ist'],
    ['In der Haltefrist', euro(s.wartet), `Haltefrist nach Versand${s.naechsteFreigabe ? `, nächste ab ${datum(s.naechsteFreigabe)}` : ''}`],
    ['Auszahlbar', `<b>${euro(s.verfuegbar)}</b>`],
    ...(s.angefordert > 0 ? [['Angefordert', euro(s.angefordert)]] : []),
    ...(s.ausgezahlt > 0 ? [['Ausgezahlt', euro(s.ausgezahlt)]] : []),
    ...(s.entfaellt > 0 ? [['Entfallen', euro(s.entfaellt), 'Storno oder Erstattung']] : []),
  ];
  return `<div class="empf-zahlen">${zeilen.map(([k, v, z]) => `<div><span>${esc(k)}</span><span>${v}</span>${z ? `<small>${esc(z)}</small>` : ''}</div>`).join('')}</div>`;
}
const ART = { guthaben: 'als Guthaben-Code', ueberweisung: 'per Überweisung', paypal: 'per PayPal' };
const STATUS = { offen: 'angefordert', ausgezahlt: 'ausgezahlt', abgelehnt: 'abgelehnt' };
function auszahlungenHTML(liste) {
  if (!liste?.length) return '';
  return `<div class="empf-liste"><p class="tiny left"><b>Deine Auszahlungen</b></p>${liste.map((a) => `<p class="tiny left">${esc(datum(a.at))} · ${euro(a.betrag)} ${esc(ART[a.ausgezahltArt || a.art] || '')}${a.zielMaskiert ? ` (${esc(a.zielMaskiert)})` : ''} · ${esc(STATUS[a.status] || a.status)}${a.ausgezahltAt ? ` am ${esc(datum(a.ausgezahltAt))}` : ''}${a.guthabenCode ? ` · Code <code class="empf-code">${esc(a.guthabenCode)}</code>` : ''}</p>`).join('')}</div>`;
}
const bedingungenLink = (pr, text = 'Teilnahmebedingungen') => `<a href="${esc(pr.bedingungen || '/mitmachen')}" target="_blank" rel="noopener">${text}</a>`;
function startHTML(r) {
  const pr = r.programm;
  if (!r.emailBestaetigt) return '<p class="tiny left">✉️ Bitte bestätige zuerst oben deine E-Mail-Adresse – dann kannst du mitmachen.</p>';
  return `<form id="empf-start" class="empf-form" novalidate>
      <label>Anzeigename <input type="text" id="empf-alias" maxlength="30" autocomplete="nickname" value="${esc(r.teilnahme?.alias || r.vorschlagAlias || '')}" required>
        <small class="tiny left">So steht es an deinen Galerie-Entwürfen${pr.linkFuerAlle ? ' – und bei Bestellenden: „Empfohlen von …“' : ''}.</small></label>
      <label class="co-check"><input type="checkbox" id="empf-bed" required><span>Ich habe die ${bedingungenLink(pr)} gelesen und bin mindestens 18 Jahre alt.</span></label>
      <button class="btn btn-primary" type="submit">Mitmachen</button>
    </form>`;
}
/** Provision offen (vorgemerkt, in der Haltefrist, auszahlbar oder angefordert)? */
const geldOffen = (s) => ['vorgemerkt', 'wartet', 'verfuegbar', 'angefordert'].some((k) => Number(s?.[k]) > 0);
/**
 * Zustimmung nötig? Fehlt sie (Freischaltung durch den Inhaber), steht der Kasten oben — bei laufender Teilnahme immer, nach dem Ende
 * nur, solange noch Provision offen ist (sonst gibt es nichts auszuzahlen; „Wieder mitmachen?“ fragt die Bedingungen ohnehin ab)
 */
const zustimmungNoetig = (r) => !!r?.teilnahme?.zustimmung?.offen && !r.teilnahme.gesperrt && (r.teilnahme.aktiv || geldOffen(r.summen));
/**
 * Zustimmung zu den Teilnahmebedingungen (Häkchen „gelesen, mindestens 18“) — fehlt sie (Freischaltung durch den Inhaber), steht der
 * Kasten oben; auszahlen können wir erst danach (der Server prüft das auch). Bis dahin sehen Bestellende statt des Anzeigenamens nur den Code.
 */
function zustimmungHTML(r) {
  const t = r.teilnahme, pr = r.programm;
  if (!zustimmungNoetig(r)) return '';
  const einleitung = t.aktiv && t.linkOk && t.partner
    ? 'Wir haben dich als Partnerin bzw. Partner freigeschaltet – dein Link und dein Code gelten schon. Bevor wir dir etwas auszahlen können, bestätige bitte einmal:'
    : 'Bevor wir dir etwas auszahlen können, bestätige bitte einmal:';
  const nurCode = t.aktiv && t.linkOk ? `<p class="tiny left">Bis dahin sehen Bestellende statt deines Anzeigenamens „${esc(t.alias)}“ nur deinen Code.</p>` : '';
  return `<form id="empf-zustimmung" class="empf-zustimmung" novalidate>
      <p class="tiny left"><b>${esc(einleitung)}</b></p>
      <label class="co-check"><input type="checkbox" id="empf-zu-bed" required><span>Ich habe die ${bedingungenLink(pr)} gelesen und bin mindestens 18 Jahre alt.</span></label>
      ${nurCode}<button class="btn btn-primary" type="submit">Zustimmen</button>
    </form>`;
}
function auszahlungHTML(r) {
  const s = r.summen, pr = r.programm, a = r.auszahlung || {};
  if (a.offen) return '<p class="tiny left">📨 Deine Auszahlung ist angefordert – wir melden uns, sobald sie erledigt ist.</p>';
  if (a.zustimmungFehlt && zustimmungNoetig(r)) {   // der Kasten steht oben (nach dem Ende ohne offene Provision nicht: nichts auszuzahlen)
    const zuWenig = !(Number(s.verfuegbar) > 0) || Number(s.verfuegbar) + 0.005 < Number(pr.mindestAuszahlung);
    return `<p class="tiny left">Auszahlen können wir, sobald du oben den Teilnahmebedingungen zugestimmt hast${zuWenig ? ` – ab ${euro(pr.mindestAuszahlung)} auszahlbarem Betrag` : ''}.</p>`;
  }
  if (!a.moeglich) return `<p class="tiny left">Auszahlen können wir ab ${euro(pr.mindestAuszahlung)} auszahlbarem Betrag.</p>`;
  if (!auszahlungOffen) return `<button type="button" class="btn btn-primary" id="empf-aus-start">💶 Auszahlung über ${euro(s.verfuegbar)} anfordern</button>`;
  return `<form id="empf-aus" class="empf-form" novalidate>
      <p class="tiny left"><b>Auszahlung über ${euro(s.verfuegbar)}</b> – wie möchtest du sie bekommen?</p>
      <label class="co-check"><input type="radio" name="empf-art" value="guthaben" checked><span>Als Guthaben-Code für den Shop (kommt per E-Mail)</span></label>
      <label class="co-check"><input type="radio" name="empf-art" value="ueberweisung"><span>Per Überweisung</span></label>
      <label class="co-check"><input type="radio" name="empf-art" value="paypal"><span>Per PayPal</span></label>
      <div class="empf-ziel" data-art="ueberweisung" hidden>
        <label>IBAN <input type="text" id="empf-iban" autocomplete="off" inputmode="text" maxlength="42" placeholder="DE…"></label>
        <label>Kontoinhaber <input type="text" id="empf-inhaber" autocomplete="name" maxlength="80"></label>
      </div>
      <div class="empf-ziel" data-art="paypal" hidden>
        <label>E-Mail-Adresse deines PayPal-Kontos <input type="email" id="empf-paypal" autocomplete="email" maxlength="254"></label>
      </div>
      <p class="tiny left">IBAN bzw. PayPal-Adresse nutzen wir nur für diese Auszahlung und löschen sie 30 Tage danach.</p>
      <div class="modal-btns" style="justify-content:space-between"><button type="button" class="btn btn-ghost" id="empf-aus-abbr">Abbrechen</button><button class="btn btn-primary" type="submit">Anfordern</button></div>
    </form>`;
}
/** „Teilnahme beenden“ mit Rückfrage in der Zeile */
const endeHTML = (frage) => (endeFragen
  ? `<p class="tiny left">Wirklich beenden? ${esc(frage)} <button type="button" class="linkbtn" id="empf-ende-ja">Ja, beenden</button> · <button type="button" class="linkbtn" id="empf-ende-nein">Nein</button></p>`
  : '<p class="tiny left"><button type="button" class="linkbtn" id="empf-ende">Teilnahme beenden</button></p>');
const PARTNER_SATZ = 'Persönliche Empfehlungslinks und -codes vergeben wir an ausgewählte Partnerinnen und Partner.';
function kontoZeigen() {
  const box = $('#acc-empfehlung');
  const r = stand;
  if (!box || !r) return;
  const pr = r.programm, t = r.teilnahme, s = r.summen;
  const auf = box.open;
  const bestaetigen = zustimmungNoetig(r);
  const kopf = `<summary>🤝 Empfehlen &amp; verdienen${bestaetigen ? ' <span class="empf-sum">· bitte bestätigen</span>' : s && s.verfuegbar > 0 ? ` <span class="empf-sum">· ${euro(s.verfuegbar)} auszahlbar</span>` : ''}</summary>`;
  let inhalt;
  if (!t) {
    // Mit „Link für alle“ und gleichen Sätzen: der Satz einmal für Entwürfe und Link
    inhalt = `<p class="tiny left">${pr.linkFuerAlle && gleicherSatz(pr.prozent, pr.prozentGalerie)
      ? `Mit formsam Geld verdienen: Du bekommst ${pzB(pr.prozentGalerie)} vom Preis der Vasen (ohne Versand), wenn jemand deine Entwürfe aus der Galerie bestellt – und ebenso für alles andere, was über deinen persönlichen Link oder den Teilen-Link deiner Entwürfe bestellt wird. Ausgezahlt wird als Guthaben für den Shop oder per Überweisung/PayPal.`
      : `Mit formsam Geld verdienen: Bestellt jemand deine Entwürfe aus der Galerie, bekommst du ${pzB(pr.prozentGalerie)} vom Preis dieser Vasen (ohne Versand) – als Guthaben für den Shop oder per Überweisung/PayPal.
      ${pr.linkFuerAlle ? `Für alles andere, was über deinen persönlichen Link bestellt wird – auch über den Teilen-Link deiner Entwürfe –, bekommst du ${pzB(pr.prozent)}.` : PARTNER_SATZ}`}</p>
      <p class="tiny left">Für die Bestellenden ändert sich am Preis nichts. Alle Regeln stehen in den ${bedingungenLink(pr)}.</p>${startHTML(r)}`;
  } else if (t.gesperrt) {
    inhalt = `<p class="tiny left">⚠️ Deine Teilnahme ist gesperrt – eine Auszahlung kannst du gerade nicht selbst anfordern. Schreib uns bitte: Provisionen, die nicht auf dem Verstoß beruhen, zahlen wir dir nach Klärung aus.</p>${zahlenHTML(s)}${auszahlungenHTML(r.auszahlungen)}`;
  } else if (!pr.aktiv) {
    // Programm pausiert: keine neuen Provisionen, kein Link — schon verdiente bleiben auszahlbar
    inhalt = `${zustimmungHTML(r)}<p class="tiny left">Das Empfehlungsprogramm ist gerade pausiert – es entstehen keine neuen Provisionen${t.kennung ? ', und ein persönlicher Link gilt gerade nicht' : ''}. Schon verdiente Provisionen kannst du dir weiter auszahlen lassen.</p>
      ${zahlenHTML(s)}${auszahlungHTML(r)}${auszahlungenHTML(r.auszahlungen)}`;
  } else if (!t.aktiv) {
    inhalt = `${zustimmungHTML(r)}<p class="tiny left">Deine Teilnahme ist beendet${t.beendetAt ? ` (seit ${esc(datum(t.beendetAt))})` : ''} – neue Provisionen entstehen nicht mehr. Schon verdiente Provisionen kannst du dir weiter auszahlen lassen.</p>
      ${zahlenHTML(s)}${auszahlungHTML(r)}${auszahlungenHTML(r.auszahlungen)}
      <p class="tiny left"><b>Wieder mitmachen?</b></p>${startHTML(r)}`;
  } else if (!t.linkOk) {
    // Dabei, ohne persönlichen Link: nur der Galerie-Teil
    inhalt = `${zustimmungHTML(r)}<p class="tiny left">Du machst mit: Bestellt jemand einen deiner Galerie-Entwürfe unverändert, bekommst du <b>${esc(prozent(t.satzGalerie))}</b> vom Preis dieser Vasen – ohne Versand. Dein Anzeigename an den Entwürfen: „${esc(t.alias)}“. ${PARTNER_SATZ}</p>
      <p class="tiny left">Teilst du deine Entwürfe in sozialen Netzwerken, kennzeichne den Beitrag bitte als „Anzeige“ – mehr in den ${bedingungenLink(pr)}.</p>
      ${zahlenHTML(s)}${auszahlungHTML(r)}${auszahlungenHTML(r.auszahlungen)}
      ${endeHTML('Für deine Galerie-Entwürfe entstehen dann keine neuen Provisionen mehr.')}`;
  } else {
    const p = t.partner;
    const rabatt = rabattVon(p?.rabatt);
    const codeZeile = `<div class="empf-code-zeile"><span>Dein Code: <code class="empf-code" id="empf-code">${esc(t.codeAnzeige || t.code)}</code></span><button type="button" class="btn btn-ghost" id="empf-code-copy">Code kopieren</button></div>
      <p class="tiny left">Den Code können Bestellende auch in der Kasse eintippen (Feld „Gutscheincode“).</p>`;
    const rabattText = rabatt > 0
      ? `Wer deinen Link oder Code nutzt, bekommt <b>${esc(prozent(rabatt))}</b> Rabatt auf die Vasen (ohne Versand)${p.mitAktion ? '' : ', nicht zusammen mit einer laufenden Aktion'}. Nenne den Rabatt bitte nur so, wie er hier steht.`
      : 'Am Preis ändert dein Link bzw. Code für die Bestellenden nichts.';
    inhalt = `${zustimmungHTML(r)}<p class="tiny left">Dein persönlicher Link (Anzeigename „${esc(t.alias)}“):</p>
      <div class="coupon-row empf-link"><input type="text" id="empf-link" readonly value="${esc(t.link)}" aria-label="Dein Empfehlungslink"><button type="button" class="btn btn-ghost" id="empf-copy">Kopieren</button><button type="button" class="btn btn-ghost" id="empf-share">${TEILEN_ICON}Teilen</button></div>
      ${codeZeile}
      <p class="tiny left">${rabattText}</p>
      <p class="tiny left">${provisionSatz({ link: t.satz, galerie: t.satzGalerie, nachRabatt: rabatt > 0 })} Reichst du Entwürfe in der Galerie ein, tragen auch ihr Teilen-Link und deine Seite unter „Meine Entwürfe“ deinen Code. Weil du für Empfehlungen Geld bekommst, ist das Werbung: Kennzeichne Beiträge bitte deutlich, zum Beispiel mit „Anzeige“ – mehr in den ${bedingungenLink(pr)}.</p>
      ${zahlenHTML(s, { link: true })}${auszahlungHTML(r)}${auszahlungenHTML(r.auszahlungen)}
      ${endeHTML(`Dein Link und dein Code gelten dann sofort nicht mehr${p ? ' – auch die Freischaltung endet' : ''}.`)}`;
  }
  box.innerHTML = `${kopf}${inhalt}<p class="tiny left ${meldungOk ? 'ok-msg' : 'warn-msg'}" id="empf-msg" role="status"${meldung ? '' : ' hidden'}>${esc(meldung)}</p>`;
  box.open = auf;
  box.hidden = false;
  verdrahten(box);
}
function zeigeMeldung(text, ok = false) {
  meldung = text || ''; meldungOk = ok;
  const el = $('#empf-msg');
  if (el) { el.textContent = meldung; el.hidden = !meldung; el.classList.toggle('ok-msg', ok); el.classList.toggle('warn-msg', !ok); }
}
async function nachAktion(r, ok = '') {
  if (!r.ok) { zeigeMeldung(`⚠️ ${r.error}`); return false; }
  stand = r; meldung = ok; meldungOk = true;
  loeschHinweis(r);
  kontoZeigen();
  return true;
}
function verdrahten(box) {
  $('#empf-start', box)?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alias = $('#empf-alias', box).value;
    if (!$('#empf-bed', box).checked) return zeigeMeldung('⚠️ Bitte bestätige die Teilnahmebedingungen und dass du mindestens 18 Jahre alt bist.');
    const r = await kontoApi('/api/auth/empfehlung/start', { alias, bedingungen: true });
    await nachAktion(r, r.ok ? (r.teilnahme?.linkOk ? '✅ Willkommen! Dein Link ist bereit.' : '✅ Willkommen! Reich deine Entwürfe in der Galerie ein – wird einer bestellt, bekommst du deinen Anteil.') : '');
  });
  $('#empf-zustimmung', box)?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!$('#empf-zu-bed', box).checked) return zeigeMeldung('⚠️ Bitte bestätige, dass du die Teilnahmebedingungen gelesen hast und mindestens 18 Jahre alt bist.');
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    const r = await kontoApi('/api/auth/empfehlung/zustimmen', { bedingungen: true });
    btn.disabled = false;
    await nachAktion(r, r.ok ? '✅ Danke – du hast den Teilnahmebedingungen zugestimmt.' : '');
  });
  $('#empf-copy', box)?.addEventListener('click', () => kopieren(stand?.teilnahme?.link, { feld: '#empf-link', was: 'Link' }));
  $('#empf-code-copy', box)?.addEventListener('click', () => kopieren(stand?.teilnahme?.codeAnzeige || stand?.teilnahme?.code, { feld: '#empf-code', was: 'Code' }));
  $('#empf-share', box)?.addEventListener('click', async () => {
    const url = stand?.teilnahme?.link;
    if (!url) return;
    if (navigator.share) {
      try { await navigator.share({ title: 'formsam – Vasen selbst gestalten', text: 'Gestalte deine eigene Vase bei formsam:', url }); return; } catch (err) { if (err?.name === 'AbortError') return; }
    }
    kopieren(url, { feld: '#empf-link', was: 'Link' });
  });
  $('#empf-aus-start', box)?.addEventListener('click', () => { auszahlungOffen = true; meldung = ''; kontoZeigen(); $('#empf-aus input[name="empf-art"]', box)?.focus(); });
  $('#empf-aus-abbr', box)?.addEventListener('click', () => { auszahlungOffen = false; meldung = ''; kontoZeigen(); });
  const form = $('#empf-aus', box);
  if (form) {
    const artWahl = () => form.querySelector('input[name="empf-art"]:checked')?.value || 'guthaben';
    const umschalten = () => { for (const z of form.querySelectorAll('.empf-ziel')) z.hidden = z.dataset.art !== artWahl(); };
    form.addEventListener('change', umschalten);
    umschalten();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const art = artWahl();
      const body = { art, ...(art === 'ueberweisung' ? { iban: $('#empf-iban', form).value, kontoinhaber: $('#empf-inhaber', form).value } : {}), ...(art === 'paypal' ? { paypal: $('#empf-paypal', form).value } : {}) };
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      const r = await kontoApi('/api/auth/empfehlung/auszahlung', body);
      btn.disabled = false;
      if (r.ok) auszahlungOffen = false;
      // Zustimmung fehlt (z. B. in einem zweiten Tab): Abschnitt neu laden, der Kasten zum Zustimmen steht dann oben
      if (!r.ok && r.code === 'zustimmung') { auszahlungOffen = false; await kontoLaden(); zeigeMeldung(`⚠️ ${r.error}`); return; }
      // angefordert: die Zeile „📨 Deine Auszahlung ist angefordert …“ steht schon im Abschnitt — keine zweite Meldung
      if (!(await nachAktion(r, '')) && r.feld) form.querySelector(`#empf-${r.feld === 'kontoinhaber' ? 'inhaber' : r.feld}`)?.focus();
    });
  }
  $('#empf-ende', box)?.addEventListener('click', () => { endeFragen = true; meldung = ''; kontoZeigen(); });
  $('#empf-ende-nein', box)?.addEventListener('click', () => { endeFragen = false; kontoZeigen(); });
  $('#empf-ende-ja', box)?.addEventListener('click', async () => {
    endeFragen = false;
    const r = await kontoApi('/api/auth/empfehlung/ende', {});
    await nachAktion(r, r.ok ? 'Deine Teilnahme ist beendet.' : '');
  });
}
/** Link bzw. Code in die Zwischenablage — ohne Clipboard-API (http, ältere Browser) markieren und um Strg+C bitten */
async function kopieren(text, { feld = '#empf-link', was = 'Link' } = {}) {
  if (!text) return;
  try { await navigator.clipboard.writeText(text); showToast(was === 'Code' ? `📋 Code ${text} kopiert` : '🔗 Link kopiert'); return; } catch { /* ohne Clipboard-API: markieren */ }
  const el = $(feld);
  if (el instanceof HTMLInputElement) { el.focus(); el.select(); } else if (el) {
    const sel = window.getSelection(), rng = document.createRange();
    rng.selectNodeContents(el); sel?.removeAllRanges(); sel?.addRange(rng);
  }
  showToast(`${was} markiert – jetzt kopieren (Strg+C).`);
}
// Abgemeldet: Abschnitt leeren (der nächste Konto-Dialog lädt neu)
window.addEventListener('ovju:abgemeldet', () => { stand = null; meldung = ''; auszahlungOffen = false; endeFragen = false; loeschHinweis(null); const b = $('#acc-empfehlung'); if (b) { b.hidden = true; b.innerHTML = ''; } });

// ---------------------------------------------------------------------------
// Startseite: Abschnitt „Mit formsam Geld verdienen“ (#geld-verdienen, nach den Entwürfen) — nur bei laufendem Programm, Sätze aus den
// Einstellungen (/api/pricing → empfehlungSaetze); sonst bleibt er verborgen (ältere index.html ohne Abschnitt: nichts zu tun).
// index.html enthält die Entwürfe-Fassung (persönliche Links nur für ausgewählte Partner); mit „Link für alle“ (empfehlungSaetze.linkFuerAlle)
// setzt geldAbschnitt die Link-Fassung ein, solange der Abschnitt noch verborgen ist — es verschiebt sich nichts.
// ---------------------------------------------------------------------------
const GELD_LINK_SCHRITTE = [
  ['Konto anlegen und mitmachen', 'Registrieren, E-Mail-Adresse bestätigen und im Konto bei „Empfehlen &amp; verdienen“ mitmachen – du bekommst deinen persönlichen Link.'],
  ['Entwurf einreichen oder Link teilen', 'Zeig deine Vase bei den „Entwürfen zum Nachbestellen“ oder teile deinen Link mit Freunden, im Blog oder in sozialen Netzwerken.'],
  ['Bei Bestellungen Anteil bekommen', 'Wird darüber bestellt, bekommst du deinen Anteil – als Guthaben für den Shop oder per Überweisung bzw. PayPal.'],
];
function geldAbschnitt() {
  const sek = $('#geld-verdienen');
  if (!sek) return;
  const s = programmAn() ? getPricing()?.empfehlungSaetze : null;
  const ok = !!s && Number.isFinite(Number(s.galerie)) && Number.isFinite(Number(s.link));
  if (ok && s.linkFuerAlle === true) {
    $('#geld-saetze').innerHTML = gleicherSatz(s.galerie, s.link)
      ? `${pzB(s.galerie)} Provision – auf deine Entwürfe und auf alles, was über deinen Link bestellt wird. Vom Preis der Vasen, ohne Versand.`
      : `${pzB(s.galerie)} auf deine Entwürfe, ${pzB(s.link)} auf alles andere, was über deinen Link bestellt wird – vom Preis der Vasen, ohne Versand.`;
    const steps = $('#geld-steps');
    if (steps) steps.innerHTML = GELD_LINK_SCHRITTE.map(([h, p], i) => `<div class="step"><div class="step-num">${i + 1}</div><h3>${h}</h3><p>${p}</p></div>`).join('');
    const satz = $('#geld-fuss-satz');
    if (satz) satz.textContent = 'Teilst du deinen Link oder deine Entwürfe in sozialen Netzwerken, kennzeichne den Beitrag bitte als Werbung (z. B. „Anzeige“).';
  } else if (ok) {
    $('#geld-saetze').innerHTML = `${pzB(s.galerie)} vom Preis jeder bestellten Vase deiner Entwürfe – ohne Versand. Persönliche Empfehlungslinks vergeben wir an ausgewählte Partnerinnen und Partner.`;
  }
  sek.hidden = !ok;
}
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('[data-geld-konto]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  $('#account-btn')?.click();   // angemeldet: Konto-Dialog (dort „Empfehlen & verdienen“), sonst die Anmeldung
});

// ---------------------------------------------------------------------------
// Start: erst, wenn die Preise (und damit der Programmschalter) geladen sind — app.js lädt sie gleich beim Start
// ---------------------------------------------------------------------------
(async () => {
  for (let i = 0; i < 600 && !getPricing(); i++) await new Promise((r) => setTimeout(r, 50));
  geldAbschnitt();
  if (!programmAn()) { hinweiseZeigen(); return; }
  startFertig = start();
  await startFertig;
  hinweiseZeigen();
})();
