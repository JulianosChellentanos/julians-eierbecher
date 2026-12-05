// formsam — Anfrageformular (ein Dialog für „Farbe anfragen“ und „Individuelles Angebot“; Desktop und Handy)
//   openAnfrage({ anlass: 'farbe', farbe: { id, name }, schrift?, code? }) — Farbe, die es nur auf Anfrage gibt (Konfigurator; Warenkorb
//                     und Listen geben den Design-Code ihrer Position mit, sonst das aktuelle Design); schrift = die Schriftfarbe einer
//                     Farbschrift ist angefragt (Texte sprechen dann von der Schrift, die Meldung an den Shop nennt „Schriftfarbe“)
//   openAnfrage({ anlass: 'angebot' })                      — Sonderwunsch (Hinweis im Konfigurator, FAQ, Fußzeile, Adresse #angebot)
//   openAnfrage({ anlass: 'uhren' })                        — „Gib mir Bescheid“ von der Seite /uhren (Coming soon; Adresse #uhren-bescheid):
//                     ohne Design-Code und ohne Farbe, Nachricht vorausgefüllt
// Name, E-Mail, Nachricht (je Anlass vorausgefüllt), bei Farben „Gib mir Bescheid, sobald die Farbe bestellbar ist“; das Design geht als
// Design-Code mit (dieselbe Code-Funktion wie „Design-Code anzeigen“, abwählbar). Ein neuer Code entsteht erst beim Absenden und nur
// mit Häkchen — wer das Formular nur öffnet oder abbricht, hinterlässt nichts auf dem Server (Datenschutzerklärung „Design-Codes“).
// Unsichtbares Fallen-Feld „website“ gegen Bots. Der Dialog öffnet über einem offenen Warenkorb bzw. einer Liste (die bleiben offen,
// beim Schließen geht der Fokus zurück an den auslösenden Knopf).
// POST /api/anfrage → Meldung an den Shop (Antwort kommt von Hand von der Antwortadresse — es gibt bewusst keine automatische Mail an
// die angegebene Adresse). Elemente mit data-anfrage="angebot" (oder Links auf #angebot) öffnen den Dialog ohne eigenes Skript.
import { getUser, emailLokalFehler } from './auth.js';
import { getPricing } from './pricing.js';
import { formatCode } from './designcode.js';

const $ = (s) => document.querySelector(s);
let getDesign = null;      // async () => { code, config } — vom Konfigurator (app.js)
let stand = null;          // { anlass, farbe, schrift } des offenen Dialogs
let codeFest = null;       // vorhandener Design-Code (Liste, Warenkorbzeile mit Code) — wird nur angezeigt und mitgeschickt
let codeHolen = null;      // () => Promise<Code> — erzeugt den Code des Designs erst beim Absenden (nur mit Häkchen)

/** Antwortadresse aus /api/pricing → kontakt.email (Reply-To der Shop-Mails, sonst Firmen-E-Mail) — '' ohne */
export const kontaktEmail = () => String(getPricing()?.kontakt?.email || '').trim();

// Farbe „auf Anfrage“: nur „ab wann“ — den Preis zeigt der Konfigurator wie bei jeder Farbe, der Text stellt ihn nicht in Frage
const TEXTE = {
  farbe: {
    titel: '✉️ Farbe anfragen',
    lead: (f) => `„${f}“ gibt es gerade nur auf Anfrage. Schreib uns kurz – wir sagen dir, ab wann wir deine Vase in dieser Farbe drucken können.`,
    nachricht: (f) => `Hallo, ich hätte meine Vase gern in „${f}“. Ab wann wäre das möglich, und wie lange würde es dauern?`,
  },
  schrift: {
    titel: '✉️ Schriftfarbe anfragen',
    lead: (f) => `Die Schriftfarbe „${f}“ gibt es gerade nur auf Anfrage. Schreib uns kurz – wir sagen dir, ab wann wir die Schrift deiner Vase in dieser Farbe drucken können.`,
    nachricht: (f) => `Hallo, ich hätte die Schrift auf meiner Vase gern in „${f}“. Ab wann wäre das möglich, und wie lange würde es dauern?`,
  },
  uhren: {
    titel: '⌚ Uhren: Gib mir Bescheid',
    // 12 Monate = server.js ANFRAGE_MONATE (danach löscht der Shop die Anfrage; Datenschutzerklärung „Anfrageformular“)
    lead: () => 'formsam arbeitet an Uhren aus dem 3D-Drucker. Bestellen kannst du sie noch nicht – schreib uns, dann sagen wir dir einmal Bescheid, sobald es sie gibt. Deinen Wunsch heben wir dafür bis zu 12 Monate auf.',
    nachricht: () => 'Hallo, bitte gib mir Bescheid, sobald es Uhren von formsam gibt.',
  },
  angebot: {
    titel: '💬 Individuelles Angebot',
    lead: () => 'Andere Größe, mehr Stück, eine besondere Farbe oder eine ganz eigene Form? Beschreib uns deinen Wunsch – wir melden uns mit einem individuellen Angebot.',
    nachricht: () => 'Hallo, ich hätte gern ein individuelles Angebot. Mein Wunsch: ',
  },
};

function fehler(text, feld = null) {
  const el = $('#anf-error');
  el.textContent = text || '';
  el.hidden = !text;
  if (feld) $(`#anf-${feld}`)?.focus();
}
/** Hinweis zum angehängten Design: „Mein aktuelles Design mitschicken (Design-Code K7P-3QX)“ */
function codeZeile(text) { const el = $('#anf-code-name'); if (el) el.textContent = text; }

export function openAnfrage({ anlass = 'angebot', farbe = null, schrift = false, code: designCode = null } = {}) {
  const dlg = $('#anfrage-modal');
  if (!dlg) return;
  const a = anlass === 'farbe' && farbe ? 'farbe' : anlass === 'uhren' ? 'uhren' : 'angebot';
  stand = { anlass: a, farbe: a === 'farbe' ? { id: farbe.id, name: farbe.name } : null, schrift: a === 'farbe' && schrift === true };
  const t = TEXTE[stand.schrift ? 'schrift' : a];
  $('#anf-title').textContent = t.titel;
  $('#anf-lead').textContent = t.lead(stand.farbe?.name || '');
  const mail = kontaktEmail();
  const direkt = $('#anf-direkt');
  if (direkt) { direkt.hidden = !mail; $('#anf-direkt-mail').textContent = mail; }
  // Nachricht nur neu vorausfüllen, wenn sie leer ist oder noch der Vorschlag eines Anlasses — Getipptes bleibt stehen
  const msg = $('#anf-nachricht');
  const vorschlaege = new Set(Object.values(TEXTE).map((x) => x.nachricht(stand.farbe?.name || '')));
  if (!msg.value.trim() || vorschlaege.has(msg.value) || msg.dataset.vorschlag === msg.value) {
    msg.value = t.nachricht(stand.farbe?.name || '');
    msg.dataset.vorschlag = msg.value;
  }
  $('#anf-notify-row').hidden = a !== 'farbe';
  const u = getUser();
  if (u && !$('#anf-name').value) $('#anf-name').value = u.name || '';
  if (u && !$('#anf-email').value) $('#anf-email').value = u.email || '';
  $('#anfrage-form').hidden = false;
  $('#anf-done').hidden = true;
  fehler('');
  $('#anf-submit').disabled = false;
  // designCode: vorhandener Code (Liste, Warenkorbzeile mit Code) oder Funktion → Promise<Code> (Warenkorbzeile ohne Code); sonst das
  // aktuelle Design des Konfigurators. Neue Codes entstehen erst beim Absenden (absenden) — hier wird nichts gespeichert.
  codeFest = a !== 'uhren' && typeof designCode === 'string' && designCode ? designCode : null;
  codeHolen = codeFest || a === 'uhren' ? null : typeof designCode === 'function' ? designCode : getDesign ? () => getDesign().then((d) => d?.code || null) : null;   // Uhren: kein Design
  $('#anf-code').checked = true;
  $('#anf-code-row').hidden = !codeFest && !codeHolen;
  const was = $('#anf-code-was'); if (was) was.textContent = designCode ? 'Das Design' : 'Mein aktuelles Design';
  codeZeile(codeFest ? `Design-Code ${formatCode(codeFest)}` : 'als Design-Code');
  if (!dlg.open) dlg.showModal();
  setTimeout(() => ($('#anf-name').value ? msg : $('#anf-name')).focus(), 60);
}

async function absenden(e) {
  e.preventDefault();
  const btn = $('#anf-submit');
  if (btn.disabled || !stand) return;
  const name = $('#anf-name').value.trim(), email = $('#anf-email').value.trim(), nachricht = $('#anf-nachricht').value.trim();
  if (name.length < 2) return fehler('Bitte gib deinen Namen an.', 'name');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fehler('Bitte gib eine gültige E-Mail-Adresse an – dorthin bekommst du unsere Antwort.', 'email');
  const lokal = emailLokalFehler(email);
  if (lokal) return fehler(lokal, 'email');
  if (!nachricht) return fehler('Bitte schreib uns kurz, was du dir wünschst.', 'nachricht');
  btn.disabled = true;
  fehler('');
  // Design-Code nur mit Häkchen: vorhandener Code, sonst jetzt erzeugen (höchstens 8 s — klappt es nicht, geht die Anfrage ohne Code)
  const mitCode = !$('#anf-code-row').hidden && $('#anf-code').checked;
  let c = mitCode ? codeFest : null;
  if (mitCode && !c && codeHolen) {
    codeZeile('wird erstellt …');
    c = await Promise.race([Promise.resolve().then(codeHolen).catch(() => null), new Promise((r) => setTimeout(() => r(null), 8000))]);
    codeZeile(c ? `Design-Code ${formatCode(c)}` : 'gerade nicht verfügbar');
    if (c) codeFest = c;   // ein neuer Versuch (z. B. nach einer Fehlermeldung) schickt denselben Code
  }
  let r;
  try {
    const res = await fetch('/api/anfrage', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        anlass: stand.anlass, farbe: stand.farbe?.id || undefined, schrift: stand.schrift || undefined, name, email, nachricht,
        benachrichtigen: stand.anlass === 'farbe' && $('#anf-notify').checked, code: c || undefined, website: $('#anf-website').value,
      }),
    });
    r = await res.json().catch(() => ({ ok: false, error: 'Der Shop antwortet gerade nicht – bitte versuch es gleich noch einmal.' }));
  } catch { r = { ok: false, error: 'Keine Verbindung zum Shop – bitte prüf deine Internetverbindung und versuch es noch einmal.' }; }
  btn.disabled = false;
  if (!r?.ok) return fehler(r?.error || 'Das hat gerade nicht geklappt – bitte versuch es noch einmal.', ['name', 'email', 'nachricht'].includes(r?.feld) ? r.feld : null);
  const von = String(r.antwortVon || kontaktEmail() || '').trim();
  $('#anf-done-text').textContent = `Danke! Wir melden uns per E-Mail bei dir${von ? ` (von ${von})` : ''}.`;
  $('#anfrage-form').hidden = true;
  $('#anf-done').hidden = false;
  $('#anf-nachricht').value = ''; delete $('#anf-nachricht').dataset.vorschlag;
  $('#anf-done-close')?.focus();
}

/** Einmal beim Start: Dialog verdrahten, Klicks auf [data-anfrage] und Links auf #angebot abfangen, #angebot in der Adresse öffnen */
export function initAnfrage(opts = {}) {
  getDesign = typeof opts.getDesign === 'function' ? opts.getDesign : null;
  const dlg = $('#anfrage-modal');
  if (!dlg) return;
  $('#anfrage-form').addEventListener('submit', absenden);
  for (const id of ['#anf-close', '#anf-cancel', '#anf-done-close']) $(id)?.addEventListener('click', () => dlg.close());
  for (const f of ['name', 'email', 'nachricht']) $(`#anf-${f}`)?.addEventListener('input', () => { if (!$('#anf-error').hidden) fehler(''); });
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('[data-anfrage="angebot"], a[href="#angebot"]');
    if (!el) return;
    e.preventDefault();
    openAnfrage({ anlass: 'angebot' });
  });
  if (location.hash === '#angebot') openAnfrage({ anlass: 'angebot' });
  // „Gib mir Bescheid“ von der Seite /uhren (lib/seiten.js) — auch Links auf #uhren-bescheid innerhalb des Shops
  const uhren = () => { if (location.hash === '#uhren-bescheid') { openAnfrage({ anlass: 'uhren' }); try { history.replaceState(history.state, '', location.pathname + location.search); } catch { /* alte Browser */ } } };
  uhren();
  window.addEventListener('hashchange', uhren);
}
