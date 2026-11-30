// formsam — Desktop-Startseite: gemeinsame Daten und Helfer für js/startseite.js und die Team-Module (ss-*.js).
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
 * Führendes farbiges Emoji („✅ Druckbar …“, „⛔ Gravur …“, „🔥 Aktionspreis …“, „🛒 Warenkorb“, „⌚ Uhren: …“) im ersten Textknoten
 * entfernen — Designsystem der Desktop-Startseite: nur dünne Linien-Icons. app.js und die Dialog-Skripte schreiben diese Texte bei jeder
 * Änderung neu → beobachten. Nur der Anfang wird geändert, nur wenn dort ein Emoji steht (keine Schleife), und nur ab 701 px (wird das
 * Fenster schmaler, bleiben neue Texte wie am Handy). Das Handy ersetzt dieselben Zeichen durch Linien-Icons (mobile-home.js initIcons).
 * Nutzer: js/ss-konfigurator.js (Texte im Konfigurator), js/startseite.js (Dialog-Überschriften).
 */
// nur farbige Emoji (Emoji-Darstellung bzw. mit Variantenwähler FE0F) — Pfeile wie „↗ Design-Code“ oder „↺ Zurücksetzen“ bleiben
const EMOJI_VORN = /^\s*(?:(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)\uFE0F?\s*)+/u;
const DESKTOP = typeof matchMedia === 'function' ? matchMedia('(min-width: 701px)') : { matches: true };
export function ohneEmoji(el) {
  if (!el) return;
  const weg = () => {
    if (!DESKTOP.matches) return;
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
