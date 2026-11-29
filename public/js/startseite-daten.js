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
