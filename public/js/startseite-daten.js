// formsam — Startseite (alle Breiten): gemeinsame Daten und Helfer für js/startseite.js und die Team-Module (ss-*.js).
// ladeStartseite() holt GET /api/startseite genau einmal (lib/startseite.js, server.js startseiteOeffentlich); ohne Antwort (Netz, ältere
// Server-Fassung, Wartung) kommt LEER — jeder Abschnitt bleibt dann ausgeblendet, nie ein Platzhalter.
export const LEER = Object.freeze({
  ok: false, social: [], kontakt: { email: '', telefon: '', erreichbarkeit: '' }, aktionCode: null, bewertungen: null, siegel: [], presse: [], sets: [],
});
let laden = null;
/** → Promise der öffentlichen Startseiten-Daten (einmal je Seitenaufruf) */
export function ladeStartseite() {
  laden ??= fetch('/api/startseite', { headers: { accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null)
    .then((d) => (d && d.ok ? d : LEER));
  return laden;
}
/** HTML maskieren — alle nutzer- und admingesteuerten Texte nur so (oder per textContent) einsetzen */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Nur https-Adressen in href (die Admin-Prüfung lässt nichts anderes durch; doppelt hält besser) */
export const sichereUrl = (u) => (typeof u === 'string' && /^https:\/\/[^\s<>"']+$/.test(u) ? u : '');
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/**
 * Sprung zu einem Eingabefeld (Banner „Mit persönlicher Gravur“ → Gravurfeld, js/ss-bilder.js bzw. am Handy js/ss-handy-konfigurator.js):
 * Fokus setzt die Seite nur mit Maus oder Tastatur (tastatur = der Klick kam von der Tastatur, ev.detail 0). Am Touchgerät (iPhone, iPad)
 * holte ein focus() kurz nach dem Antippen die Bildschirmtastatur mitten in den weichen Sprung: iOS schob die Seite dann selbst zum Feld
 * (unter die klebende Vorschau, an der festen Preisleiste vorbei) und zoomte bei Schrift unter 16 px hinein — die Seite stand verschoben
 * und vergrößert da. Dort wird das Feld nach dem Sprung stattdessen kurz hervorgehoben; antippen öffnet die Tastatur wie gewohnt.
 */
export const fokusSelbst = (tastatur = false) => tastatur || !matchMedia('(pointer: coarse)').matches;
/** Feld kurz hervorheben (zwei weiche Ring-Pulse, css/startseite-konfigurator.css .ss-hervor) — bei reduzierter Bewegung nichts */
export function hervorheben(el) {
  if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.classList.remove('ss-hervor');
  void el.offsetWidth;   // Animation neu starten, falls sie noch läuft
  el.classList.add('ss-hervor');
  clearTimeout(el.ssHervor);
  el.ssHervor = setTimeout(() => el.classList.remove('ss-hervor'), 2000);
}
/** fn, sobald die Seite nicht mehr scrollt (weicher Sprung zu Ende: acht Bilder bzw. 200 ms lang dieselbe Höhe — langsame Geräte zeichnen
 *  seltener) — spätestens nach max ms */
export function nachDemScrollen(fn, max = 2000) {
  const t0 = performance.now();
  let y = scrollY, ruhig = 0, seit = t0;
  const schau = () => {
    const jetzt = performance.now();
    if (scrollY === y) ruhig++; else { ruhig = 0; y = scrollY; seit = jetzt; }
    if (ruhig >= 8 || (ruhig >= 2 && jetzt - seit >= 200) || jetzt - t0 > max) fn(); else requestAnimationFrame(schau);
  };
  requestAnimationFrame(schau);
}

/**
 * Führendes farbiges Emoji („✅ Druckbar …“, „⛔ Gravur …“, „🔥 Aktionspreis …“, „🛒 Warenkorb“, „⌚ Uhren: …“) im ersten Textknoten
 * entfernen — Designsystem der Desktop-Startseite: nur dünne Linien-Icons. app.js und die Dialog-Skripte schreiben diese Texte bei jeder
 * Änderung neu → beobachten. Nur der Anfang wird geändert, nur wenn dort ein Emoji steht (keine Schleife) — auf allen Breiten (eine
 * Gestaltung; die Linien-Icons der alten Handy-Seite kamen aus mobile-home.js, gelöscht am 05.12.2026).
 * Nutzer: js/ss-konfigurator.js (Texte im Konfigurator), js/startseite.js (Dialog-Überschriften).
 */
// nur farbige Emoji (Emoji-Darstellung bzw. mit Variantenwähler FE0F) — Pfeile wie „↗ Design-Code“ oder „↺ Zurücksetzen“ bleiben
const EMOJI_VORN = /^\s*(?:(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)\uFE0F?\s*)+/u;
export function ohneEmoji(el) {
  if (!el) return;
  const weg = () => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!n.nodeValue.trim()) continue;
      if (EMOJI_VORN.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(EMOJI_VORN, '');
      break;
    }
  };
  new MutationObserver(weg).observe(el, { childList: true, characterData: true, subtree: true });
  weg();
}

// Emoji im ganzen Text (Dialoge, js/startseite.js dialoge): Emoji-Darstellung, alles aus dem Emoji-Block ab U+1F000 (auch 🗑 und 👁 ohne
// Variantenwähler) und jedes Bildzeichen mit FE0F — samt Hautton und ZWJ-Folgen. Typografische Zeichen ohne FE0F bleiben (↗ ↩ ↔ ⬇ ♥ © ✳).
const EMOJI = '(?:\\p{Emoji_Presentation}|[\\u{1F000}-\\u{1FAFF}]|\\p{Extended_Pictographic}\\uFE0F)(?:\\uFE0F|[\\u{1F3FB}-\\u{1F3FF}]|\\u200D(?:\\p{Emoji_Presentation}|[\\u{1F000}-\\u{1FAFF}]|\\p{Extended_Pictographic})\\uFE0F?)*';
const EMOJI_MIT_RAUM = new RegExp(`(\\s*)(?:${EMOJI})+(\\s*)`, 'gu');
/**
 * Text ohne farbige Emoji (reine Funktion, auch für die Prüfung): am Anfang samt folgendem Leerraum („🔖 UNX-5HB“ → „UNX-5HB“), am Ende
 * samt vorangehendem („… an. 🎉“ → „… an.“), dazwischen bleibt ein Leerzeichen („· 🍽️ Untersetzer“ → „· Untersetzer“). Leerraum vor bzw.
 * nach dem Textknoten bleibt (Abstand zum Nachbarelement).
 */
export function textOhneEmoji(t) {
  return String(t).replace(EMOJI_MIT_RAUM, (m, vor, nach, pos, ganz) => {
    const anfang = pos === 0, ende = pos + m.length === ganz.length;
    if (anfang && ende) return vor || nach ? ' ' : '';
    if (anfang) return vor;
    if (ende) return nach;
    return vor || nach ? ' ' : '';
  });
}
/**
 * Keine Ausrufezeichen (Tonalität des Entwurfs: „klar, ruhig, kurz. Keine Ausrufezeichen“): am Satzende ein Punkt („Bestellung
 * eingegangen!“ → „…eingegangen.“, „Danke! Wir melden uns …“ → „Danke. Wir melden uns …“), in einer Knopfbeschriftung entfällt es.
 * Was in „…“ steht (Titel, Listen- und Anzeigenamen der Kundschaft), bleibt unverändert.
 */
export function textOhneAusruf(t, knopf = false) {
  const teile = String(t).split(/(„[^“]*“)/);
  return teile.map((teil, i) => {
    if (i % 2) return teil;
    if (knopf && i === teile.length - 1) teil = teil.replace(/([\p{L}\p{N})])!+(\s*)$/u, '$1$2');
    return teil.replace(/([\p{L}\p{N})])!+(?=\s|$)/gu, '$1.');
  }).join('');
}
