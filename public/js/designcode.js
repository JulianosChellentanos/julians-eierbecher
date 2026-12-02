// formsam — Design-Codes: kurzer Code ⇄ komplettes Design (Form, Muster, Gravur, Farbe …)
// Server vergibt den Code deterministisch (gleiches Design → gleicher Code), speichert die Konfiguration.
import { showToast } from './mobile.js';
const $ = (s) => document.querySelector(s);

export const formatCode = (c) => c ? String(c).replace(/(.{3})(?=.)/g, '$1-') : '';
// Altes Präfix „OVJU“ (Codes aus der Zeit vor formsam) wird weiter akzeptiert und abgeschnitten
export const normalizeCode = (raw) => String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^OVJU/, '');
/** HTML-Sonderzeichen maskieren — Pflicht für alles, was aus Nutzer-/Serverdaten per innerHTML gerendert wird
 *  (Gravurtext, Farbnamen, Codes …); geteilte Design-Codes/Listen bringen fremde Eingaben in den eigenen Browser. */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Teilen-Symbol für Knöpfe (#ss-i-teilen in index.html: Kasten, oben offen, Pfeil nach oben — wie bei iOS; Größe: style.css .teilen-i). Der
 *  Knopf behält seinen Text bzw. sein aria-label. Galerie, Konto und Listen; js/empfehlung.js schreibt dasselbe Markup selbst */
export const TEILEN_ICON = '<svg class="teilen-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#ss-i-teilen"/></svg>';

/** Design speichern → Code */
export async function saveDesign(config) {
  const r = await (await fetch('/api/design', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ config }),
  })).json();
  if (!r.ok) throw new Error(r.error || 'Design konnte nicht gespeichert werden');
  return r.code;
}

/** Fehler mit HTTP-Status (404 = gibt es nicht) — Antworten ohne JSON (Fehlerseite eines Proxys beim Neustart) ergeben einen deutschen Satz */
export const apiFehler = (status, text) => Object.assign(new Error(text), { status });
/** Code → Konfiguration */
export async function loadDesign(code) {
  const c = normalizeCode(code);
  if (c.length < 4) throw apiFehler(400, 'Bitte einen Design-Code eingeben (z. B. K7P-3QX).');
  let res;
  // Netz weg: deutscher Satz statt „Failed to fetch“ (Code-Dialog, Link, „Original-Design laden“) — status 0 = vorübergehend
  try { res = await fetch(`/api/design/${encodeURIComponent(c)}`); } catch { throw apiFehler(0, 'Der Design-Code ließ sich gerade nicht laden – bitte versuch es gleich noch einmal.'); }
  const r = await res.json().catch(() => null);
  if (!r?.ok) throw apiFehler(res.status, r?.error || (res.status === 404 ? 'Diesen Design-Code gibt es nicht – bitte prüfen.' : 'Der Design-Code ließ sich gerade nicht laden – bitte versuch es gleich noch einmal.'));
  return { code: r.code, config: r.config };
}

export const designLink = (code) => `${location.origin}${location.pathname}?d=${code}`;

/** Vorschaubild (JPEG data-URL) zu einem Design-Code hochladen — für Listen & Warenkorb */
export async function uploadThumb(code, dataURL) {
  if (!code || !dataURL || !dataURL.startsWith('data:image/jpeg')) return false;
  try { const r = await fetch(`/api/design/${code}/thumb`, { method: 'PUT', body: dataURL }); return r.ok; }
  catch { return false; }
}

let getThumb = null;    // () => JPEG data-URL der aktuellen Vorschau (optional)
let getConfig = null;   // () => config des aktuellen Designs
let whenReady = null;   // () => Promise: Vorschau zeigt den aktuellen Stand (Modell rechnet im Hintergrund)
let applyConfig = null; // (config) => Design in den Konfigurator laden
let lastCode = null;
let onListCode = null;  // (code) => Liste öffnen, wenn ein Listen-Code eingegeben wird
let lastSig = null;

async function showCurrent() {
  if (whenReady) { $('#dc-code').classList.add('busy'); await whenReady(); } // Code erst für den fertig berechneten Stand
  const cfg = getConfig();
  const sig = JSON.stringify(cfg);
  const out = $('#dc-code'); const link = $('#dc-link');
  if (sig !== lastSig) {
    out.textContent = '…'; out.classList.add('busy');
    try { lastCode = await saveDesign(cfg); lastSig = sig; if (getThumb) uploadThumb(lastCode, getThumb()); }
    catch (e) { out.textContent = '—'; $('#dc-err').textContent = e.message; return; }
  }
  out.classList.remove('busy');
  out.textContent = formatCode(lastCode);
  link.value = designLink(lastCode);
}

export function openCodeDialog(mode = 'show') {
  $('#dc-err').textContent = '';
  $('#dc-msg').textContent = '';
  $('#dc-input').value = '';
  $('#code-modal').showModal();
  if (mode === 'enter') { $('#dc-input').focus(); return; }
  showCurrent();
}

/** Text in die Zwischenablage — mit Fallback für http:// (Clipboard-API gibt es nur auf https/localhost) */
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* weiter mit Fallback */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
  // In einen offenen modalen Dialog hängen — alles außerhalb ist „inert“ und ließe sich nicht selektieren
  const host = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
  host.appendChild(ta);
  ta.select(); ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

async function copy(text, btn) {
  const ok = await copyText(text);
  const old = btn.textContent;
  btn.textContent = ok ? '✓ Kopiert' : 'Bitte markieren & kopieren';
  btn.classList.toggle('ok', ok);
  if (!ok) { const out = $('#dc-code'); const r = document.createRange(); r.selectNodeContents(out); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); }
  setTimeout(() => { btn.textContent = old; btn.classList.remove('ok'); }, 1800);
}

async function loadFromInput() {
  const err = $('#dc-err'); err.textContent = '';
  const btn = $('#dc-load'); btn.disabled = true;
  try {
    const raw = normalizeCode($('#dc-input').value);
    if (/^L(?:[A-Z0-9]{6}|[A-Z0-9]{9})$/.test(raw) && onListCode) { // Listen-Code (L + 6, neu L + 9 Zeichen) → Liste öffnen
      // Dialog erst nach dem Laden schließen — sonst stünde ein Fehler (Liste unbekannt, kein Netz) im geschlossenen Dialog
      try { await onListCode(raw); } catch (e) {
        throw apiFehler(e?.status ?? 0, e?.status ? e.message : 'Die Liste ließ sich gerade nicht laden – bitte versuch es gleich noch einmal.');
      }
      $('#code-modal').close();
    } else {
      const { code, config } = await loadDesign(raw);
      await applyConfig(config, code);
      $('#code-modal').close();
      history.replaceState(null, '', `${location.pathname}?d=${code}#konfigurator`);
      // eingetippter Code geladen: die Handy-Startseite (js/ss-handy-konfigurator.js) bringt die Bühne ins Bild, wenn sie es noch nicht ist
      window.dispatchEvent(new CustomEvent('ovju:code-geladen', { detail: { code } }));
    }
  } catch (e) { err.textContent = e.message; }
  btn.disabled = false;
}

/** Parameter (d bzw. l) aus Adresse und Anker nehmen — ohne neuen History-Eintrag */
export function stripURLParam(name) {
  try {
    const u = new URL(location.href);
    u.searchParams.delete(name);
    if (new RegExp(`^#${name}=`).test(u.hash)) u.hash = '';
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
  } catch { /* egal */ }
}
/** Ein Link-Code ist endgültig unbrauchbar (gibt es nicht, ungültig, Produkt abgeschaltet) — nur dann verschwindet er aus der Adresse */
export const linkUnbrauchbar = (e) => [400, 404].includes(e?.status) || !!e?.endgueltig;
/** Fehlertext für einen Link-Code: bei endgültigen Fehlern die Meldung („Diesen Design-Code gibt es nicht …“), sonst (Netz, Neustart,
 *  Fehlerseite eines Proxys) ein deutscher Satz statt technischer Meldungen */
export const linkFehler = (e, was) => (linkUnbrauchbar(e) && e.message ? e.message : `${was} aus dem Link ließ sich gerade nicht laden – bitte versuch es gleich noch einmal.`);

/** Beim Laden mit ?d=CODE bzw. #d=CODE das Design direkt öffnen. Unbekannter Code (Tippfehler im Link): Meldung statt still das
 *  Standard-Design — sonst hielte man es für das geteilte —, und der Code verschwindet aus der Adresse; bei vorübergehenden Fehlern
 *  bleibt er stehen (Neuladen versucht es noch einmal) */
export async function loadFromURL() {
  const m = (location.search + location.hash).match(/[?&#]d=([A-Za-z0-9-]{4,40})/);
  if (!m) return false;
  try {
    const { code, config } = await loadDesign(m[1]);
    await applyConfig(config, code);
    return code;
  } catch (e) {
    showToast(`🔖 ${linkFehler(e, 'Der Design-Code')}`, 6000);
    if (linkUnbrauchbar(e)) stripURLParam('d');
    return false;
  }
}

export function initDesignCodes(opts) {
  getConfig = opts.getConfig; applyConfig = opts.applyConfig; getThumb = opts.getThumb || null;
  whenReady = opts.whenReady || null;
  if (opts.onListCode) onListCode = opts.onListCode;
  $('#dc-close').addEventListener('click', () => $('#code-modal').close());
  $('#dc-copy').addEventListener('click', (e) => { if (lastCode) copy(formatCode(lastCode), e.currentTarget); });
  $('#dc-copylink').addEventListener('click', (e) => { if (lastCode) copy(designLink(lastCode), e.currentTarget); });
  $('#dc-share').addEventListener('click', async (e) => {
    if (!lastCode) return;
    if (navigator.share) {
      try { await navigator.share({ title: 'Mein formsam-Design', text: `Design-Code ${formatCode(lastCode)}`, url: designLink(lastCode) }); } catch { /* abgebrochen */ }
    } else copy(designLink(lastCode), e.currentTarget);
  });
  $('#dc-load').addEventListener('click', loadFromInput);
  $('#dc-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); loadFromInput(); } });
  $('#dc-input').addEventListener('input', (e) => {
    const v = normalizeCode(e.target.value);
    e.target.value = formatCode(v);
  });
  if (!navigator.share) $('#dc-share').hidden = true;
  document.querySelectorAll('[data-open-code]').forEach((b) => b.addEventListener('click', () => openCodeDialog(b.dataset.openCode || 'show')));
}
