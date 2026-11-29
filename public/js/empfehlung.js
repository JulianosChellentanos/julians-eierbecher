// formsam — Empfehlungsprogramm „Empfehlen & verdienen“ im Shop (Server: Abschnitt „Empfehlungsprogramm“ in server.js, lib/empfehlung.js)
//   • ?ref=CODE auf jeder Shop-Seite (/, /?d=…, /?l=… — alles, was index.html lädt) → Code prüfen (GET /api/empfehlung/<CODE>: nur
//     gültig + Anzeigename) und mit dem Warenkorb im Browser merken (localStorage ovju-empfehlung = { code, alias, at, geprueft?,
//     vorlaeufig? }, höchstens 30 Tage; ein später geöffneter anderer Code ersetzt ihn), danach verschwindet ?ref aus der Adresse
//     (history.replaceState). Antwortet der Server nicht (Bremse, Netz), wird der Code vorläufig gemerkt — die Kasse prüft ihn ohnehin.
//     Einen gemerkten Code prüft der Browser höchstens einmal am Tag nach. Keine Klickzählung, sonst nichts.
//   • „Empfohlen von <Anzeigename>“ mit „entfernen“ in Warenkorb (#cart-empfehlung) und Kasse (#co-empfehlung)
//   • empfehlungFuerKasse() → Code für /api/checkout (cart.js kassenDaten → empfehlung); der Server prüft ihn erneut
//   • Abschnitt „Mit formsam Geld verdienen“ auf der Startseite (#geld-verdienen, nur bei laufendem Programm, Sätze aus /api/pricing)
//   • Teilen-Links der Galerie ohne eigenes ?ref: empfehlungAusLink(code) übernimmt den Code des Erstellers (js/galerie.js)
//   • Abschnitt „🤝 Empfehlen & verdienen“ im Konto-Dialog (#acc-empfehlung): mitmachen, Link kopieren/teilen, Beträge je Status,
//     Auszahlung anfordern, Teilnahme beenden (GET/POST /api/auth/empfehlung…); Hinweis auf offene Provision im Lösch-Formular (#acc-del-empf)
// Ist das Programm aus (/api/pricing → empfehlung false), gibt es weder Hinweis noch ?ref-Verarbeitung; den Konto-Abschnitt sehen dann
// nur noch Teilnehmer mit Provisionen oder Auszahlungen (verkürzt: Beträge, Auszahlung anfordern).
// Alle Texte vom Server (Anzeigename, Fehlermeldungen) kommen nur maskiert ins HTML.
import { getAuthHeaders, getUser } from './auth.js';
import { getPricing } from './pricing.js';
import { showToast } from './mobile.js';

const LS_KEY = 'ovju-empfehlung';
const REF_TAGE = 30;
const NACHPRUEFEN_MS = 864e5;   // gemerkten Code höchstens einmal am Tag beim Server nachprüfen (Bremse der Prüfroute schonen)
const CODE_RE = /^[A-Z0-9]{6,8}$/;
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const euro = (v) => (Number(v) || 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const prozent = (v) => `${(Number(v) || 0).toLocaleString('de-DE', { maximumFractionDigits: 2 })} %`;
const datum = (iso) => (iso ? new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
const codeLesbar = (c) => String(c || '').replace(/^(.{3})(?=.)/, '$1-');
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

/** Code beim Server prüfen → { gueltig, alias, code } | null (keine Antwort, Bremse 429, Netz) */
async function pruefen(code) {
  try {
    const res = await fetch(`/api/empfehlung/${encodeURIComponent(code)}`, { headers: getAuthHeaders() });
    if (!res.ok) return null;
    const j = await res.json().catch(() => null);
    return j && typeof j.gueltig === 'boolean' ? j : null;
  } catch { return null; }
}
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
  const code = String(roh ?? '').toUpperCase().replace(/[\s-]+/g, '').slice(0, 12);
  if (!CODE_RE.test(code)) return false;
  let erfolg = false;
  const j = await pruefen(code);
  const jetzt = new Date().toISOString();
  if (j?.gueltig) {
    const alias = String(j.alias || '').slice(0, 60);
    merken({ code: CODE_RE.test(String(j.code || '')) ? j.code : code, alias, at: jetzt, geprueft: jetzt });
    erfolg = true;
    // kurz (auf dem Handy ist der Hinweis einzeilig) — „entfernen“ steht in Warenkorb und Kasse
    ankunftHinweis(`🤝 Empfohlen von ${alias || 'einem Kunden'}`);
  } else if (!j) {
    // keine Antwort (Bremse hinter einer gemeinsamen Mobilfunk-IP, Netz weg): vorläufig merken — der nächste Seitenaufruf prüft
    // nach, und die Kasse prüft den Code beim Bestellen ohnehin selbst
    merken({ code, alias: '', at: jetzt, vorlaeufig: true });
    erfolg = true;   // vorläufig gemerkt (die Kasse prüft ihn) — zählt wie angenommen
  }
  return erfolg;
}
/**
 * Teilen-Link eines Galerie-Entwurfs bzw. einer Ersteller-Seite ohne eigenes ?ref (/?entwurf=<id>, /?von=<Kennung>): js/galerie.js gibt
 * den Empfehlungscode des Erstellers weiter (vom Server nur, wenn er am Programm teilnimmt) — dieselbe Prüfung und Speicherung wie ?ref.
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
  if (g && g.code === String(code).toUpperCase() && g.geprueft) return;   // schon gemerkt (Seite neu geladen) — kein zweiter Hinweis
  await codeUebernehmen(code);
}
/** Start: ?ref verarbeiten, sonst einen gemerkten Code nachprüfen (beendet/gesperrt → weg; höchstens einmal am Tag) */
async function start() {
  const roh = new URLSearchParams(location.search).get('ref');
  if (roh !== null) {
    refAusAdresse();
    return codeUebernehmen(roh);
  }
  const r = gemerkt();
  if (!r || (!r.vorlaeufig && Date.now() - Date.parse(r.geprueft || '') < NACHPRUEFEN_MS)) return;
  const j = await pruefen(r.code);
  if (!j) return;   // keine Antwort: bleibt wie gemerkt, nächster Versuch beim nächsten Aufruf
  if (!j.gueltig) { merken(null); return; }
  const { vorlaeufig, ...rest } = r;
  merken({ ...rest, alias: String(j.alias || '').slice(0, 60), geprueft: new Date().toISOString() });
}

// ---------------------------------------------------------------------------
// „Empfohlen von …“ in Warenkorb und Kasse
// ---------------------------------------------------------------------------
function hinweiseZeigen() {
  const r = programmAn() ? gemerkt() : null;
  for (const el of [$('#cart-empfehlung'), $('#co-empfehlung')]) {
    if (!el) continue;   // ältere index.html
    el.hidden = !r;
    const wer = r?.vorlaeufig ? '🤝 Empfehlungslink gemerkt' : `🤝 Empfohlen von <b>${esc(r?.alias || 'einem Kunden')}</b>`;
    el.innerHTML = r ? `${wer} – am Preis ändert das nichts. <button type="button" class="linkbtn" data-empf-weg>entfernen</button>` : '';
  }
}
document.addEventListener('click', (e) => {
  if (!e.target.closest?.('[data-empf-weg]')) return;
  merken(null);
  showToast('Empfehlung entfernt.');
});
// Warenkorb und Kasse öffnen sich per showModal → beim Öffnen frisch zeigen (Programm und Ablauf können sich geändert haben)
for (const id of ['cart-modal', 'checkout-modal', 'account-modal']) {
  const d = document.getElementById(id);
  if (!d) continue;
  new MutationObserver(() => {
    if (!d.open) return;
    if (id === 'account-modal') kontoLaden(); else hinweiseZeigen();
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
    if (j && typeof j.ok === 'boolean') return j.ok ? j : { ok: false, error: j.error || 'Das hat gerade nicht geklappt.', feld: j.feld };
    return { ok: false, error: res.status === 404 ? 'Diese Funktion gibt es gerade nicht – bitte lade die Seite neu.' : 'Das hat gerade nicht geklappt – bitte später noch einmal versuchen.' };
  } catch { return { ok: false, error: 'Keine Verbindung zum Shop – bitte Internetverbindung prüfen.' }; }
}
/** Pausiertes Programm: den Abschnitt sieht nur, wer noch Provision hat oder Auszahlungen (verdiente Provisionen bleiben auszahlbar) */
const hatGeld = (r) => !!r?.teilnahme && (r.auszahlungen?.length > 0 || ['vorgemerkt', 'wartet', 'verfuegbar', 'angefordert'].some((k) => Number(r.summen?.[k]) > 0));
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
 * danach geht es nur noch auf Nachricht (mit dem eigenen Code als Nachweis, /mitmachen § 5).
 */
function loeschHinweis(r) {
  const el = $('#acc-del-empf');
  if (!el) return;   // ältere index.html
  const s = r?.teilnahme ? r.summen : null;
  const offen = s ? (Number(s.vorgemerkt) || 0) + (Number(s.wartet) || 0) + (Number(s.verfuegbar) || 0) + (Number(s.angefordert) || 0) : 0;
  el.hidden = !(offen > 0);
  if (!(offen > 0)) { el.textContent = ''; return; }
  const code = r.teilnahme.kennung ? ` Notier dir dafür deinen Code ${codeLesbar(r.teilnahme.kennung)}.` : '';
  // Anfordern geht nur, wenn eine Auszahlung gerade möglich ist (Mindestbetrag erreicht, keine offene) — sonst ehrlich: lieber später löschen
  const rat = r.auszahlung?.offen ? 'Deine Auszahlung ist schon angefordert – sie wird auch nach dem Löschen erledigt.'
    : r.auszahlung?.moeglich ? 'Fordere die Auszahlung bitte vor dem Löschen an – danach zahle ich dir Provisionen nur noch auf deine Nachricht hin aus.'
      : 'Noch nicht auszahlbar – am besten löschst du dein Konto erst nach der Auszahlung; sonst schreib mir später mit deinem Code.';
  el.textContent = `🤝 Im Empfehlungsprogramm hast du noch ${euro(offen)} Provision offen${s.verfuegbar > 0 ? ` (davon ${euro(s.verfuegbar)} auszahlbar)` : ''}. ${rat}${code}`;
}
function zahlenHTML(s, pr) {
  const zeilen = [
    ['Bestellungen über dich', String(s.bestellungen || 0)],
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
function startHTML(r) {
  const pr = r.programm;
  if (!r.emailBestaetigt) return '<p class="tiny left">✉️ Bitte bestätige zuerst oben deine E-Mail-Adresse – dann kannst du mitmachen.</p>';
  return `<form id="empf-start" class="empf-form" novalidate>
      <label>Anzeigename <input type="text" id="empf-alias" maxlength="30" autocomplete="nickname" value="${esc(r.teilnahme?.alias || r.vorschlagAlias || '')}" required>
        <small class="tiny left">So steht es bei Bestellenden: „Empfohlen von …“ – und an deinen Galerie-Entwürfen.</small></label>
      <label class="co-check"><input type="checkbox" id="empf-bed" required><span>Ich habe die <a href="${esc(pr.bedingungen || '/mitmachen')}" target="_blank" rel="noopener">Teilnahmebedingungen</a> gelesen und bin mindestens 18 Jahre alt.</span></label>
      <button class="btn btn-primary" type="submit">Mitmachen</button>
    </form>`;
}
function auszahlungHTML(r) {
  const s = r.summen, pr = r.programm, a = r.auszahlung || {};
  if (a.offen) return '<p class="tiny left">📨 Deine Auszahlung ist angefordert – ich melde mich, sobald sie erledigt ist.</p>';
  if (!a.moeglich) return `<p class="tiny left">Auszahlen kann ich ab ${euro(pr.mindestAuszahlung)} auszahlbarem Betrag.</p>`;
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
      <p class="tiny left">IBAN bzw. PayPal-Adresse nutze ich nur für diese Auszahlung und lösche sie 30 Tage danach.</p>
      <div class="modal-btns" style="justify-content:space-between"><button type="button" class="btn btn-ghost" id="empf-aus-abbr">Abbrechen</button><button class="btn btn-primary" type="submit">Anfordern</button></div>
    </form>`;
}
function kontoZeigen() {
  const box = $('#acc-empfehlung');
  const r = stand;
  if (!box || !r) return;
  const pr = r.programm, t = r.teilnahme, s = r.summen;
  const auf = box.open;
  const kopf = `<summary>🤝 Empfehlen &amp; verdienen${s && s.verfuegbar > 0 ? ` <span class="empf-sum">· ${euro(s.verfuegbar)} auszahlbar</span>` : ''}</summary>`;
  let inhalt;
  if (!t) {
    inhalt = `<p class="tiny left">Mit formsam Geld verdienen: Bestellt jemand deine Entwürfe aus der Galerie, bekommst du <b>${esc(prozent(pr.prozentGalerie))}</b> vom Preis dieser Vasen. Für alles andere, was über deinen persönlichen Link bestellt wird – auch über den Teilen-Link deiner Entwürfe –, bekommst du <b>${esc(prozent(pr.prozent))}</b> (jeweils ohne Versand), als Guthaben für den Shop oder per Überweisung/PayPal.</p>
      <p class="tiny left">Für die Bestellenden ändert sich am Preis nichts. Alle Regeln stehen in den <a href="${esc(pr.bedingungen || '/mitmachen')}" target="_blank" rel="noopener">Teilnahmebedingungen</a>.</p>${startHTML(r)}`;
  } else if (t.gesperrt) {
    inhalt = `<p class="tiny left">⚠️ Deine Teilnahme ist gesperrt – eine Auszahlung kannst du gerade nicht selbst anfordern. Schreib mir bitte: Provisionen, die nicht auf dem Verstoß beruhen, zahle ich dir nach Klärung aus.</p>${zahlenHTML(s, pr)}${auszahlungenHTML(r.auszahlungen)}`;
  } else if (!pr.aktiv) {
    // Programm pausiert: keine neuen Provisionen, kein Link — schon verdiente bleiben auszahlbar
    inhalt = `<p class="tiny left">Das Empfehlungsprogramm ist gerade pausiert – über deinen Link entstehen keine neuen Provisionen. Schon verdiente Provisionen kannst du dir weiter auszahlen lassen.</p>
      ${zahlenHTML(s, pr)}${auszahlungHTML(r)}${auszahlungenHTML(r.auszahlungen)}`;
  } else if (!t.aktiv) {
    inhalt = `<p class="tiny left">Deine Teilnahme ist beendet${t.beendetAt ? ` (seit ${esc(datum(t.beendetAt))})` : ''} – dein alter Link gilt nicht mehr. Schon verdiente Provisionen kannst du dir weiter auszahlen lassen.</p>
      ${zahlenHTML(s, pr)}${auszahlungHTML(r)}${auszahlungenHTML(r.auszahlungen)}
      <p class="tiny left"><b>Wieder mitmachen?</b> Du bekommst dann einen neuen Code.</p>${startHTML(r)}`;
  } else {
    inhalt = `<p class="tiny left">Dein persönlicher Link (Code <b>${esc(codeLesbar(t.code))}</b>, Anzeigename „${esc(t.alias)}“):</p>
      <div class="coupon-row empf-link"><input type="text" id="empf-link" readonly value="${esc(t.link)}" aria-label="Dein Empfehlungslink"><button type="button" class="btn btn-ghost" id="empf-copy">Kopieren</button><button type="button" class="btn btn-ghost" id="empf-share">Teilen</button></div>
      <p class="tiny left">Du bekommst <b>${esc(prozent(t.satzGalerie))}</b> vom Preis jeder bestellten Vase deiner Galerie-Entwürfe und <b>${esc(prozent(t.satz))}</b> auf alles andere, was über deinen Link bestellt wird – ohne Versand. Der Teilen-Link deiner Entwürfe und deine Seite unter „Meine Entwürfe“ zählen wie dein Link. Teilst du ihn in sozialen Netzwerken, kennzeichne den Beitrag bitte als „Anzeige“ – mehr in den <a href="${esc(pr.bedingungen || '/mitmachen')}" target="_blank" rel="noopener">Teilnahmebedingungen</a>.</p>
      ${zahlenHTML(s, pr)}${auszahlungHTML(r)}${auszahlungenHTML(r.auszahlungen)}
      ${endeFragen ? '<p class="tiny left">Wirklich beenden? Dein Link gilt dann sofort nicht mehr. <button type="button" class="linkbtn" id="empf-ende-ja">Ja, beenden</button> · <button type="button" class="linkbtn" id="empf-ende-nein">Nein</button></p>'
        : '<p class="tiny left"><button type="button" class="linkbtn" id="empf-ende">Teilnahme beenden</button></p>'}`;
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
    await nachAktion(r, r.ok ? '✅ Willkommen! Dein Link ist bereit.' : '');
  });
  $('#empf-copy', box)?.addEventListener('click', () => kopieren(stand?.teilnahme?.link));
  $('#empf-share', box)?.addEventListener('click', async () => {
    const url = stand?.teilnahme?.link;
    if (!url) return;
    if (navigator.share) {
      try { await navigator.share({ title: 'formsam – Vasen selbst gestalten', text: 'Gestalte deine eigene Vase bei formsam:', url }); return; } catch (err) { if (err?.name === 'AbortError') return; }
    }
    kopieren(url);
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
async function kopieren(text) {
  if (!text) return;
  try { await navigator.clipboard.writeText(text); showToast('🔗 Link kopiert'); return; } catch { /* ohne Clipboard-API: markieren */ }
  const el = $('#empf-link');
  if (el) { el.focus(); el.select(); }
  showToast('Link markiert – jetzt kopieren (Strg+C).');
}
// Abgemeldet: Abschnitt leeren (der nächste Konto-Dialog lädt neu)
window.addEventListener('ovju:abgemeldet', () => { stand = null; meldung = ''; auszahlungOffen = false; endeFragen = false; loeschHinweis(null); const b = $('#acc-empfehlung'); if (b) { b.hidden = true; b.innerHTML = ''; } });

// ---------------------------------------------------------------------------
// Startseite: Abschnitt „Mit formsam Geld verdienen“ (#geld-verdienen, nach den Entwürfen) — nur bei laufendem Programm, Sätze aus den
// Einstellungen (/api/pricing → empfehlungSaetze); sonst bleibt er verborgen (ältere index.html ohne Abschnitt: nichts zu tun)
// ---------------------------------------------------------------------------
function geldAbschnitt() {
  const sek = $('#geld-verdienen');
  if (!sek) return;
  const s = programmAn() ? getPricing()?.empfehlungSaetze : null;
  const ok = !!s && Number.isFinite(Number(s.galerie)) && Number.isFinite(Number(s.link));
  if (ok) {
    $('#geld-saetze').innerHTML = `<b>${esc(prozent(s.galerie))}</b> auf deine Entwürfe, <b>${esc(prozent(s.link))}</b> auf alles andere über deinen Link – vom Preis der Vasen, ohne Versand.`;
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
