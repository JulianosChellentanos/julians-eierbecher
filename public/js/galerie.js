// formsam — „Entwürfe zum Nachbestellen“ (Entwürfe-Galerie): freigegebene Entwürfe aus Kundenkonten und vom Shop als Karten mit Herz,
// Teilen und Direktbestellung; Detail-Dialog (auch über /?entwurf=<id> bzw. die Teilen-Adresse /e/<id>), Einreichen aus dem
// Design-Code-Dialog („In der Galerie zeigen“) und „Meine Entwürfe in der Galerie“ im Konto. Ersteller-Seiten: /von/<Kennung> (Server) →
// /?von=<Kennung> zeigt im Bereich nur die Entwürfe dieser Person („Mehr von <Anzeigename>“ an Karten und im Detail, „Deine Seite“ im Konto).
// Empfehlungscode des Erstellers (Server liefert ihn nur, wenn er am Empfehlungsprogramm teilnimmt): geht beim Öffnen über einen Link
// (/?entwurf=, /?von=) an js/empfehlung.js — gleiche Prüfung und Speicherung wie ein ?ref-Link (ein ?ref in der Adresse geht vor).
// Server: GET /api/galerie (?sort=beliebt|neu&von&anzahl), GET /api/galerie/<id>, POST /api/galerie/<id>/like ({ an }),
// POST /api/galerie/einreichen, GET /api/galerie/meine, POST /api/galerie/<id>/zurueckziehen (server.js, Abschnitt „Entwürfe-Galerie“).
// Zuerst eingeklappt: eine Reihe (am Handy zwei), darunter „Alle n Entwürfe zeigen“ (klappe/aufklappen); Teilen mit dem Symbol #ss-i-teilen.
// Alle Texte aus Konten (Titel, Beschreibung, Anzeigename) kommen nur maskiert (esc) ins HTML.
import { fmt, unitParts, referenzpreis, referenzText, versandHTML, itemAnfrageFarbe, colorByRef, getPricing, onAktionEnde } from './pricing.js';
import { addToCart, itemTitle, itemSub } from './cart.js';
import { getAuthHeaders, getUser, openLogin } from './auth.js';
import { esc, copyText, formatCode, TEILEN_ICON } from './designcode.js';
import { showToast, bumpCart } from './mobile.js';
import { openAnfrage } from './anfrage.js';
import { produktAktiv } from './produkte.js';
import { PRODUCTS, PATTERNS } from './geometry.js';
import { galerieSig } from './galerie-regel.js';
import { empfehlungAusLink } from './empfehlung.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const SEITE = 12;

let hooks = {};            // { applyDesign(cfg, code), getDesign() → { code, config } (gespeichert, mit Vorschaubild), getThumb(),
                           //   getBild() → Bild für die Galerie (data-URL, 640 px), getConfig() → aktueller Stand }
let sortierung = 'beliebt';
let liste = [];            // geladene öffentliche Einträge
let mehr = false, laedt = false, gesamt = 0;
let quelle = null;         // im Konfigurator geöffneter Entwurf { id, sig } — „In den Warenkorb“ hängt die galerieId nur unverändert an
let offen = null;          // im Detail-Dialog gezeigter Eintrag
let einBild = null;        // Bild des Entwurfs im Einreichen-Dialog: Promise → data-URL bzw. '' (wird mit eingereicht)
let filterVon = null;      // Ersteller-Filter { kennung, name, anzahl, eigene } (/?von=<Kennung>, „Mehr von …“) oder null = alle
let aufgeklappt = false;   // „Alle n Entwürfe zeigen“ getippt — bleibt für den Besuch (auch nach Sortieren, Filter und zurück)

// ---------------------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------------------
const teilenLink = (id) => `${location.origin}/e/${encodeURIComponent(id)}`;
const erstellerLink = (k) => `/von/${encodeURIComponent(k)}`;
/** „Mehr von <Anzeigename>“ (Kundenentwürfe mit Ersteller-Seite; nicht, solange schon nur diese Person gezeigt wird) */
const mehrVonHTML = (e, cls = 'ew-mehr-von') => (e.ersteller && e.von && filterVon?.kennung !== e.ersteller
  ? `<a class="${cls}" href="${esc(erstellerLink(e.ersteller))}" data-ew-von="${esc(e.ersteller)}">Mehr von ${esc(e.von)} →</a>` : '');
const vonText = (e) => (e.von ? `von ${e.von}` : 'formsam-Entwurf');
const farbeVon = (e) => colorByRef(e.config?.color, null);
/** Farbname wie im Konfigurator („Gold (metallic)“) — Warenkorb, Kasse und Rechnung nennen ihn so */
const farbName = (c) => (c ? (c.finish && c.finish !== 'matt' ? `${c.name} (${c.finish === 'metall' ? 'metallic' : 'glänzend'})` : c.name) : '');
const posten = (e) => { const c = farbeVon(e); return { product: e.config?.product || 'vase', config: e.config || {}, color: e.config?.color || null, colorName: farbName(c), qty: 1, saucer: false }; };
const kurzMerkmale = (e) => {
  const c = e.config || {};
  const form = c.preset === 'eigene' ? 'Eigene Form' : PRODUCTS[c.product || 'vase']?.presets?.[c.preset]?.label || '';
  return [form, PATTERNS[c.pattern] || '', c.height ? `${String(Math.round(c.height) / 10).replace('.', ',')}\u00a0cm` : ''].filter(Boolean).join(' · ');   // Zahl und „cm“ nie getrennt
};
async function api(pfad, { method = 'GET', body } = {}) {
  try {
    const res = await fetch(pfad, { method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...getAuthHeaders() }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const j = await res.json().catch(() => null);
    if (j && typeof j.ok === 'boolean') return { ...j, status: res.status };
    return { ok: false, status: res.status, error: res.status === 404 ? 'Das gibt es gerade nicht – bitte lade die Seite neu.' : 'Das hat gerade nicht geklappt – bitte versuch es gleich noch einmal.' };
  } catch {
    return { ok: false, status: 0, error: 'Keine Verbindung zum Shop – bitte Internetverbindung prüfen.' };
  }
}
/** Genauer Preis für 1 Stück dieses Entwurfs (pricing.js, wie im Konfigurator und auf den Karten der Startseite — kein „ab“, die Gestaltung
 *  steht fest); während einer Aktion mit dem niedrigsten Preis der letzten 30 Tage — sichtbar in .ref-zeile, darum ist der durchgestrichene
 *  Betrag für Screenreader aus (sonst käme er zweimal) */
function preisHTML(e) {
  const it = posten(e);
  const q = unitParts(it);
  if (!(q.unit > 0)) return '';
  const ref = referenzpreis(it);
  const ship = versandHTML({ kurz: true });
  if (!ref) return `<b>${fmt(q.unit)}</b>${ship ? ` <small>${ship}</small>` : ''}`;
  return `<b class="aktion-price">${fmt(q.unit)}</b> <s class="uvp" title="${esc(referenzText(ref.tiefst))}" aria-hidden="true">${fmt(ref.tiefst)}</s>${ship ? ` <small>${ship}</small>` : ''}<small class="ref-zeile">${esc(referenzText(ref.tiefst))}</small>`;
}
/** Kaufknopf: „In den Warenkorb“, bei einer Farbe auf Anfrage „Farbe anfragen“, ohne verfügbare Farbe gesperrt */
function kaufKnopf(e, cls = '') {
  const it = posten(e);
  if (!farbeVon(e)) return `<button type="button" class="btn btn-ghost ${cls}" disabled title="Diese Farbe gibt es gerade nicht – über „Anpassen“ kannst du eine andere wählen">Farbe nicht verfügbar</button>`;
  if (itemAnfrageFarbe(it)) return `<button type="button" class="btn btn-primary ${cls}" data-ew-cart="${esc(e.id)}">Farbe anfragen</button>`;
  return `<button type="button" class="btn btn-primary ${cls}" data-ew-cart="${esc(e.id)}">In den Warenkorb</button>`;
}
/** Herz mit Zahl — die Zahl (sichtbar und vorgelesen) nur, wenn es Herzen gibt: keine „♡ 0“ */
const herzKnopf = (e) => { const n = Math.max(0, e.likes | 0); return `<button type="button" class="ew-herz${e.geliked ? ' an' : ''}" data-ew-like="${esc(e.id)}" aria-pressed="${e.geliked ? 'true' : 'false'}"
  aria-label="${esc(`${e.geliked ? 'Herz zurücknehmen' : 'Herz geben'}: „${e.titel}“${n ? ` (${n} ${n === 1 ? 'Herz' : 'Herzen'})` : ''}`)}"${e.eigener ? ' title="Dein eigener Entwurf"' : ''}><span aria-hidden="true">${e.geliked ? '♥' : '♡'}</span>${n ? `<b>${n}</b>` : ''}</button>`; };
/** Platzhalter ohne Bild (oder wenn es nicht lädt): Bildzeichen von formsam (fünf Druckschichten, #fs-l1…5 aus index.html) in der Farbe der Vase */
function platzhalterHTML(e) {
  const hex = /^#[0-9a-f]{6}$/i.test(farbeVon(e || {})?.hex || '') ? farbeVon(e).hex : '#d9cfbf';
  return `<span class="ew-platzhalter" style="--ew-farbe:${hex}" aria-hidden="true"><svg viewBox="0 0 78.99 100" focusable="false"><use href="#fs-l5"/><use href="#fs-l4"/><use href="#fs-l3"/><use href="#fs-l2"/><use href="#fs-l1"/></svg></span>`;
}
const bildHTML = (e, gross = false) => (e.bild
  ? `<img src="${esc(e.bild)}" alt="${esc(`Vase „${e.titel}“: ${kurzMerkmale(e)}`)}" loading="${gross ? 'eager' : 'lazy'}" decoding="async" width="400" height="400" data-ew-img>`
  : platzhalterHTML(e)) + (e.ki ? '<mark class="ki-tag">KI-Inszenierung</mark>' : '');
/** Lädt ein Bild nicht, steht ein ruhiger Platzhalter in der Farbe der Vase da */
function bildFallback(root) {
  for (const img of $$('img[data-ew-img]', root)) {
    img.addEventListener('error', () => {
      const e = liste.find((x) => img.closest('[data-ew]')?.dataset.ew === x.id) || offen;
      img.insertAdjacentHTML('afterend', platzhalterHTML(e));
      img.remove();
    }, { once: true });
  }
}

// ---------------------------------------------------------------------------
// Liste
// ---------------------------------------------------------------------------
/** Name des Bildknopfs: sichtbare Marken im Knopf (KI-Kennzeichnung, „Empfohlen“) in derselben Reihenfolge mit im Namen (Label im Namen) */
const bildKnopfName = (e) => `Entwurf „${e.titel}“ ansehen${e.ki ? ', KI-Inszenierung' : ''}${e.hervorgehoben ? ', Empfohlen' : ''}`;
function karteHTML(e) {
  return `<article class="ew-card" data-ew="${esc(e.id)}">
    <button type="button" class="ew-bild" data-ew-open="${esc(e.id)}" aria-label="${esc(bildKnopfName(e))}">${bildHTML(e)}${e.hervorgehoben ? '<span class="ew-badge">Empfohlen</span>' : ''}</button>
    <div class="ew-body">
      <div class="ew-zeile"><h3>${esc(e.titel)}</h3><span class="ew-icons">${herzKnopf(e)}<button type="button" class="ew-herz ew-share" data-ew-share="${esc(e.id)}" aria-label="${esc(`„${e.titel}“ teilen`)}" title="Teilen">${TEILEN_ICON}</button></span></div>
      <p class="ew-von">${esc(vonText(e))} · ${esc(kurzMerkmale(e))}</p>
      <p class="ew-preis">${preisHTML(e)}${e.bestellt > 0 ? `<span class="ew-bestellt">${e.bestellt}-mal bestellt</span>` : ''}</p>
      <div class="ew-btns">${kaufKnopf(e)}<button type="button" class="btn btn-ghost" data-ew-anpassen="${esc(e.id)}">Anpassen</button></div>
      ${mehrVonHTML(e)}
    </div>
  </article>`;
}
function render() {
  const sek = $('#entwuerfe');
  if (!sek) return;
  sek.hidden = !liste.length;
  for (const el of $$('[data-ew-nur-mit]')) el.hidden = !liste.length;   // Hinweis im Konfigurator, Link in der Fußzeile
  $('#ew-grid').innerHTML = liste.map(karteHTML).join('');
  bildFallback($('#ew-grid'));
  klappe();
  $$('[data-ew-sort]').forEach((b) => { const an = b.dataset.ewSort === sortierung; b.classList.toggle('active', an); b.setAttribute('aria-pressed', String(an)); });
  const f = $('#ew-filter');
  if (f) {
    f.hidden = !filterVon;
    f.innerHTML = filterVon ? `${filterVon.eigene ? 'Deine Entwürfe' : `Entwürfe von <b>${esc(filterVon.name)}</b>`} (${filterVon.anzahl}) · <button type="button" class="linkbtn" data-ew-share-von="${esc(filterVon.kennung)}">${TEILEN_ICON}Teilen</button> · <button type="button" class="linkbtn" data-ew-alle>Alle Entwürfe zeigen</button>` : '';
  }
}

/**
 * Eingeklappt (Wunsch: „nur ein paar zeigen und dann Fläche zum Ausklappen“): zuerst nur so viele Karten, wie das Raster in einer Reihe
 * zeigt (am Desktop 4 bzw. 3), bei zwei Spalten zwei Reihen (Handy, Tablet: 4), bei einer Spalte zwei Karten. Die Spaltenzahl steht als
 * --ew-spalten am Raster (css/startseite-designs.css, gilt auch, solange der Bereich verborgen ist) — ohne sie wird nicht eingeklappt.
 * Darunter die nächste Reihe angeschnitten mit Verlauf (.ew-vorschau, inert: weder antippbar noch fokussierbar noch vorgelesen) und
 * „Alle n Entwürfe zeigen“ (#ew-auf, aria-expanded). Aufklappen lädt erst die fehlenden Seiten nach (bis AUF_MAX — der Knopf verspricht
 * alle) und zeigt sie dann an Ort und Stelle (Fokus auf die erste neue); sind es mehr als AUF_MAX, heißt er „Weitere Entwürfe zeigen“, und
 * danach blättert „Mehr zeigen (n)“ wie bisher weiter. Nicht eingeklappt: Ersteller-Seiten (/von/…, „Mehr von …“, „Deine Entwürfe“ — dort
 * will man genau diese Entwürfe sehen), nach „Alle Entwürfe zeigen“ dort, mit einem geteilten Entwurf (/?entwurf=, er soll nach dem
 * Schließen im Raster stehen) und wenn ohnehin nicht mehr Karten da sind.
 */
function spalten() {
  const n = parseInt(getComputedStyle($('#ew-grid')).getPropertyValue('--ew-spalten'), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
const ersteZahl = (sp) => (sp >= 3 ? sp : sp * 2);
const AUF_MAX = 96;   // so viele lädt „Alle n Entwürfe zeigen“ höchstens nach (darüber „Weitere Entwürfe zeigen“)
let klappeSpalten = 0;
function klappe() {
  const grid = $('#ew-grid'), auf = $('#ew-auf'), m = $('#ew-mehr');
  if (!grid) return;
  const sp = spalten(), erst = ersteZahl(sp);
  klappeSpalten = sp;
  const zu = !!sp && !aufgeklappt && !filterVon && liste.length > erst;
  $$('.ew-card', grid).forEach((k, i) => {
    const vorschau = zu && i >= erst && i < erst + sp;
    k.hidden = zu && i >= erst + sp;
    k.classList.toggle('ew-vorschau', vorschau);
    k.inert = vorschau;
    if (vorschau) k.setAttribute('aria-hidden', 'true'); else k.removeAttribute('aria-hidden');
  });
  grid.classList.toggle('ew-zu', zu);
  grid.closest('#entwuerfe')?.querySelector('.ew-fuss')?.classList.toggle('ew-fuss-zu', zu);
  if (auf) {
    auf.hidden = !zu;
    auf.setAttribute('aria-expanded', String(!zu));
    const n = Math.max(gesamt, liste.length);
    $('.ew-auf-text', auf).textContent = n <= AUF_MAX ? `Alle ${n} Entwürfe zeigen` : 'Weitere Entwürfe zeigen';
  }
  if (m) { m.hidden = zu || !mehr; m.textContent = `Mehr zeigen (${Math.max(0, gesamt - liste.length)})`; }
}
/**
 * „Alle n Entwürfe zeigen“: fehlende Seiten nachladen (je 24, bis AUF_MAX; der Knopf ist solange gesperrt, aria-busy), dann an Ort und
 * Stelle aufklappen, Fokus auf die erste bisher verborgene Karte (Tastatur und Vorlesen lesen dort weiter). Lädt eine Seite nicht
 * (Netzfehler), klappt es mit dem auf, was da ist — „Mehr zeigen (n)“ blättert dann weiter.
 */
let aufLaedt = false;
async function aufklappen() {
  if (aufLaedt) return;
  const auf = $('#ew-auf');
  if (mehr && !filterVon && liste.length < AUF_MAX) {
    aufLaedt = true;
    if (auf) { auf.disabled = true; auf.setAttribute('aria-busy', 'true'); }
    try {
      for (let i = 0; i < 8 && mehr && !filterVon && liste.length < AUF_MAX; i++) {
        const n = liste.length;
        await laden({ anzahl: Math.min(24, AUF_MAX - liste.length) });
        if (liste.length === n) break;
      }
    } finally {
      aufLaedt = false;
      if (auf) { auf.disabled = false; auf.removeAttribute('aria-busy'); }
    }
  }
  const erst = ersteZahl(spalten());
  aufgeklappt = true;
  klappe();
  $$('#ew-grid .ew-card')[erst]?.querySelector('.ew-bild')?.focus({ preventScroll: true });
}

async function laden({ neu = false, anzahl = SEITE } = {}) {
  if (laedt) return;
  laedt = true;
  const von = neu ? 0 : liste.length;
  const r = await api(`/api/galerie?sort=${sortierung}&von=${von}&anzahl=${anzahl}${filterVon ? `&ersteller=${encodeURIComponent(filterVon.kennung)}` : ''}`);
  laedt = false;
  if (!r.ok && filterVon && r.status === 404) {
    // Ersteller-Seite gibt es nicht (mehr) — alle Entwürfe zeigen
    filterVon = null; vonAusAdresseEntfernen();
    showToast('Diese Entwürfe gibt es nicht (mehr) in der Galerie – hier sind andere.', 5000);
    return laden({ neu: true });
  }
  if (!r.ok) { if (neu && !liste.length) render(); return; }
  if (filterVon && r.ersteller) filterVon = { ...filterVon, ...r.ersteller };
  const neue = Array.isArray(r.eintraege) ? r.eintraege : [];
  liste = neu ? neue : [...liste, ...neue.filter((x) => !liste.some((y) => y.id === x.id))];
  mehr = !!r.mehr; gesamt = Number(r.gesamt) || liste.length;
  render();
}
/** Nach An-/Abmeldung: Herzen und „eigener Entwurf“ neu (die Liste bleibt so lang wie bisher) */
async function neuLaden() {
  const n = Math.max(SEITE, liste.length);
  const r = await api(`/api/galerie?sort=${sortierung}&von=0&anzahl=${Math.min(24, n)}${filterVon ? `&ersteller=${encodeURIComponent(filterVon.kennung)}` : ''}`);
  if (!r.ok) return;
  if (filterVon && r.ersteller) filterVon = { ...filterVon, ...r.ersteller };
  liste = r.eintraege || []; mehr = !!r.mehr; gesamt = Number(r.gesamt) || liste.length;
  render();
  if (offen) { const e = liste.find((x) => x.id === offen.id); if (e) { offen = e; detailRender(); } }
}

const finde = (id) => liste.find((x) => x.id === id) || (offen?.id === id ? offen : null) || angemeldet.get(id) || null;
function alleAktualisieren(e) {
  for (const x of [liste.find((y) => y.id === e.id), offen?.id === e.id ? offen : null, angemeldet.get(e.id)]) if (x && x !== e) Object.assign(x, { likes: e.likes, geliked: e.geliked });
  for (const b of $$(`[data-ew-like="${CSS.escape(e.id)}"]`)) b.outerHTML = herzKnopf(e);
  // andere Stellen mit demselben Entwurf (Desktop-Startseite: js/ss-designs.js) zeichnen ihr Herz selbst neu
  window.dispatchEvent(new CustomEvent('ovju:galerie-herz', { detail: { id: e.id, likes: e.likes, geliked: !!e.geliked } }));
}

// ---------------------------------------------------------------------------
// Aktionen: Herz, Warenkorb, Anpassen, Teilen
// ---------------------------------------------------------------------------
const herzLaeuft = new Set();
async function herz(id) {
  const e = finde(id);
  if (!e || herzLaeuft.has(id)) return;
  if (!getUser()) {
    detailSchliessen();
    openLogin('Melde dich an, um Entwürfen ein Herz zu geben – so siehst du auch, was dir gefallen hat.', () => neuLaden());
    return;
  }
  if (e.eigener) { meldung('Deinem eigenen Entwurf kannst du kein Herz geben – aber teilen!'); return; }
  const an = !e.geliked;
  if (an && !getUser().emailVerified) { meldung('Bitte bestätige zuerst deine E-Mail-Adresse (Link aus der Willkommensmail, im Konto „Link erneut senden“) – dann kannst du Herzen vergeben.'); return; }
  herzLaeuft.add(id);
  const vorher = { likes: e.likes, geliked: e.geliked };
  Object.assign(e, { geliked: an, likes: Math.max(0, e.likes + (an ? 1 : -1)) });
  alleAktualisieren(e);
  const r = await api(`/api/galerie/${encodeURIComponent(id)}/like`, { method: 'POST', body: { an } });
  herzLaeuft.delete(id);
  if (r.ok) { Object.assign(e, { likes: r.likes, geliked: r.geliked }); alleAktualisieren(e); return; }
  Object.assign(e, vorher); alleAktualisieren(e);
  if (r.status === 401) { detailSchliessen(); openLogin('Deine Anmeldung ist abgelaufen – bitte melde dich neu an.', () => neuLaden()); return; }
  meldung(r.error);
}
/** Meldung: im offenen Detail-Dialog dort (der Toast läge unter dem Dialog), sonst als Toast */
function meldung(text) {
  const box = $('#ew-m-msg');
  if ($('#ew-modal')?.open && box) { box.textContent = text; box.hidden = false; return; }
  showToast(text, 4000);
}
function inDenWarenkorb(id) {
  const e = finde(id);
  if (!e) return;
  const it = posten(e);
  if (!produktAktiv(it.product, getPricing())) return meldung('Dieses Produkt ist gerade nicht bestellbar.');
  const anf = itemAnfrageFarbe(it);
  if (anf) { openAnfrage({ anlass: 'farbe', farbe: anf.farbe, schrift: anf.schrift, code: e.code }); return; }
  const c = farbeVon(e);
  detailSchliessen();
  // galerieId: der Server prüft sie gegen den Design-Code des Eintrags (nur unverändert gilt sie als Bestellung aus der Galerie)
  if (addToCart({ config: e.config, code: e.code, color: it.color, colorName: it.colorName, colorHex: c?.hex || '#cccccc', thumb: e.bild, galerieId: e.id })) bumpCart();
}
async function anpassen(id) {
  const e = finde(id);
  if (!e || !hooks.applyDesign) return;
  detailSchliessen();
  if (await hooks.applyDesign(e.config, e.code) === false) return;
  quelle = { id: e.id, sig: galerieSig(e.config) };
  sprungStopp?.();   // ein laufendes Nachführen zum Bereich (/entwuerfe, ?entwurf=) zöge sonst zurück
  $('#konfigurator')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
async function teilen(id, btn) {
  const e = finde(id) || { id, titel: '' };
  const url = teilenLink(id);
  if (navigator.share) {
    try { await navigator.share({ title: `${e.titel} – Vase bei formsam`, text: `Schau mal: die Vase „${e.titel}“ bei formsam – so bestellen oder selbst anpassen.`, url }); return; } catch (err) { if (err?.name === 'AbortError') return; }
  }
  const ok = await copyText(url);
  knopfQuittung(btn, ok ? '✓' : '!');
  meldung(ok ? '🔗 Link kopiert – teil ihn, wo du magst.' : `Link: ${url}`);
}
/** Kurz „✓“ bzw. „✓ kopiert“ im Knopf, danach wieder sein Inhalt samt Teilen-Symbol (innerHTML — textContent verlöre das Symbol) */
function knopfQuittung(btn, text) {
  if (!btn) return;
  if (!btn.dataset.ewAlt) btn.dataset.ewAlt = btn.innerHTML;   // zweimal schnell getippt: den ursprünglichen Inhalt behalten
  btn.textContent = text;
  clearTimeout(btn.ewQuittung);
  btn.ewQuittung = setTimeout(() => { btn.innerHTML = btn.dataset.ewAlt; delete btn.dataset.ewAlt; }, 1600);
}
/** Ersteller-Seite teilen (/von/<Kennung> — Vorschau für soziale Netzwerke, gibt ggf. den Empfehlungscode weiter) */
async function teilenVon(kennung, name, btn) {
  const url = `${location.origin}${erstellerLink(kennung)}`;
  if (navigator.share) {
    try { await navigator.share({ title: `Entwürfe von ${name || 'formsam'} – formsam`, text: `Schau mal: Vasen von ${name || 'formsam'} bei formsam – so bestellen oder selbst anpassen.`, url }); return; } catch (err) { if (err?.name === 'AbortError') return; }
  }
  const ok = await copyText(url);
  knopfQuittung(btn, ok ? '✓ kopiert' : '!');
  meldung(ok ? '🔗 Link kopiert – teil ihn, wo du magst.' : `Link: ${url}`);
}
/** ?von aus der Adresse nehmen (Filter aufgehoben) */
function vonAusAdresseEntfernen() {
  try { const u = new URL(location.href); if (u.searchParams.has('von')) { u.searchParams.delete('von'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); } } catch { /* alte Browser */ }
}
/** Nur die Entwürfe einer Person zeigen (Klick auf „Mehr von …“, /?von=<Kennung>) bzw. wieder alle (kennung null) */
async function filterSetzen(kennung, { name = '', adresse = true } = {}) {
  detailSchliessen();
  filterVon = kennung ? { kennung, name, anzahl: 0, eigene: false } : null;
  if (adresse) {
    try {
      const u = new URL(location.href);
      if (kennung) u.searchParams.set('von', kennung); else u.searchParams.delete('von');
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    } catch { /* alte Browser */ }
  }
  await laden({ neu: true });
  zumBereich();
}
/** Für „In den Warenkorb“ im Konfigurator: Kennung des dort geöffneten Galerie-Entwurfs, solange das Design unverändert ist, sonst null */
export function galerieIdFuer(config, farbe) {
  if (!quelle) return null;
  return galerieSig(config, farbe) === quelle.sig ? quelle.id : null;
}

/**
 * Zum Bereich springen (/entwuerfe, /?entwurf=<id>, Fußzeile, Hinweis im Konfigurator): sofort (nicht weich — html{scroll-behavior:smooth}
 * liefe sonst gegen den Seitenaufbau) und, solange darüber noch Inhalt nachlädt (Foto-Galerie, Showcase-Bilder, Schriften), für kurze
 * Zeit nachführen — bis jemand selbst scrollt, tippt oder eine Taste drückt.
 */
let sprungStopp = null;
function zumBereich() {
  const sek = $('#entwuerfe');
  if (!sek || sek.hidden) return;
  sprungStopp?.();
  const hin = () => {
    const top = sek.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(sek).scrollMarginTop) || 0);
    if (Math.abs(top - scrollY) <= 2) return;
    try { scrollTo({ top, behavior: 'instant' }); } catch { scrollTo(0, top); }   // ältere Browser kennen 'instant' nicht
  };
  hin();
  if (typeof ResizeObserver !== 'function') return;
  const ro = new ResizeObserver(hin);
  ro.observe(document.body);
  const ende = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
  const stopp = () => { ro.disconnect(); clearTimeout(t); for (const ev of ende) removeEventListener(ev, stopp, true); if (sprungStopp === stopp) sprungStopp = null; };
  const t = setTimeout(stopp, 12000);
  for (const ev of ende) addEventListener(ev, stopp, { capture: true, passive: true });
  sprungStopp = stopp;
}

// ---------------------------------------------------------------------------
// Detail-Dialog (Klick aufs Bild, /?entwurf=<id>)
// ---------------------------------------------------------------------------
/**
 * „Inhalt melden“ (Art. 16 DSA, /mitmachen § 7): E-Mail an die Kontaktstelle aus dem Impressum (/api/pricing → anbieter.email) mit den
 * Angaben, die eine Meldung braucht — Adresse des Entwurfs, Begründung, Name und E-Mail-Adresse, Erklärung in gutem Glauben. Ohne Adresse
 * (noch nicht geladen) kein Link.
 */
function meldenHTML(e) {
  const pr = getPricing();
  const mail = String(pr?.anbieter?.email || pr?.kontakt?.email || '').trim();
  if (!/^[^\s@<>"'?&]+@[^\s@<>"'?&]+$/.test(mail)) return '';
  const adresse = `${location.origin}/e/${e.id}`;
  const betreff = `Meldung Galerie-Entwurf ${e.id}`;
  const text = `Ich melde den Entwurf „${e.titel}“ in der formsam-Galerie: ${adresse}\n\nWas ist daran rechtswidrig, und warum?\n\n\nMein Name:\nMeine E-Mail-Adresse:\n\nIch bin in gutem Glauben davon überzeugt, dass meine Angaben richtig und vollständig sind.`;
  return `<p class="tiny ew-melden"><a href="mailto:${esc(mail)}?subject=${encodeURIComponent(betreff)}&amp;body=${encodeURIComponent(text)}" data-ew-melden="${esc(e.id)}">Inhalt melden</a> – falls dieser Entwurf deiner Meinung nach rechtswidrig ist</p>`;
}
function detailRender() {
  const e = offen, box = $('#ew-m-body');
  if (!e || !box) return;
  const it = posten(e);
  $('#ew-m-titel').textContent = e.titel;
  box.innerHTML = `<div class="ew-m-bild">${bildHTML(e, true)}</div>
    <div class="ew-m-text">
      <p class="ew-von">${esc(vonText(e))}${e.bestellt > 0 ? ` · ${e.bestellt}-mal bestellt` : ''}${mehrVonHTML(e) ? ` · ${mehrVonHTML(e, 'ew-mehr-von-inline')}` : ''}</p>
      ${e.beschreibung ? `<p class="ew-m-beschr">${esc(e.beschreibung)}</p>` : ''}
      <p class="ew-m-merkmale"><b>${esc(itemTitle(it))}</b><br><small>${esc(itemSub(it))}</small></p>
      <p class="ew-preis">${preisHTML(e)}</p>
      <div class="ew-btns">${kaufKnopf(e)}<button type="button" class="btn btn-ghost" data-ew-anpassen="${esc(e.id)}">Anpassen</button></div>
      <div class="ew-m-sozial">${herzKnopf(e)}<button type="button" class="btn btn-ghost ew-share-lang" data-ew-share="${esc(e.id)}">${TEILEN_ICON}Teilen</button>
        <span class="tiny">Design-Code ${esc(formatCode(e.code))}</span></div>
      <p class="tiny warn-msg" id="ew-m-msg" role="status" hidden></p>
      ${meldenHTML(e)}
    </div>`;
  bildFallback(box);
}
function detailOeffnen(e) {
  offen = e;
  detailRender();
  const d = $('#ew-modal');
  if (d && !d.open) d.showModal();
}
function detailSchliessen() { const d = $('#ew-modal'); if (d?.open) d.close(); }
/** /?entwurf=<id> (aus der Teilen-Seite /e/<id> und den Mails): Bereich zeigen und den Entwurf öffnen */
async function ausAdresse() {
  const u = new URL(location.href);
  const id = (u.searchParams.get('entwurf') || '').trim().toUpperCase();
  if (!id) return false;
  // immer einzeln abrufen: nur der Einzelabruf nennt den Empfehlungscode des Erstellers (ref), die Liste nicht
  const e = (await api(`/api/galerie/${encodeURIComponent(id)}`)).eintrag || liste.find((x) => x.id === id);
  zumBereich();
  if (!e) {
    showToast('Diesen Entwurf gibt es nicht (mehr) in der Galerie – hier sind andere.', 5000);
    u.searchParams.delete('entwurf'); history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    return true;
  }
  // geteilter Entwurf: aufgeklappt, damit seine Karte nach dem Schließen im Raster steht (nicht hinter „Alle n Entwürfe zeigen“)
  aufgeklappt = true;
  klappe();
  detailOeffnen(e);
  if (e.ref) empfehlungAusLink(e.ref);   // Teilen-Link ohne eigenes ?ref: Code des Erstellers (nur Teilnehmer, vom Server geprüft)
  // „In den Warenkorb“ der Produktseite /vasen/<slug> (/?entwurf=<id>&kaufen=1): gleich wie der Knopf im Dialog — einmal, dann ohne ?kaufen
  if (u.searchParams.get('kaufen') === '1') {
    u.searchParams.delete('kaufen'); history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    inDenWarenkorb(e.id);
  }
  return true;
}

// ---------------------------------------------------------------------------
// Einreichen („In der Galerie zeigen“ im Design-Code-Dialog)
// ---------------------------------------------------------------------------
function einFehler(text) { const el = $('#ew-ein-err'); el.textContent = text || ''; el.hidden = !text; }
export async function einreichenOeffnen() {
  $('#code-modal')?.open && $('#code-modal').close();
  const user = getUser();
  if (!user) { openLogin('Melde dich an, um deinen Entwurf in der Galerie zu zeigen.', () => einreichenOeffnen()); return; }
  const d = $('#ew-ein-modal');
  $('#ew-ein-form').hidden = false; $('#ew-ein-done').hidden = true;
  einFehler('');
  const a = $('#ew-ein-a');
  if (!a.value.trim()) a.value = String(user.name || '').trim().split(/\s+/)[0].slice(0, 30);
  $('#ew-ein-submit').disabled = !user.emailVerified;
  if (!user.emailVerified) einFehler('Bitte bestätige zuerst deine E-Mail-Adresse – den Link hast du nach der Registrierung per Mail bekommen; im Konto kannst du ihn erneut anfordern.');
  // Gravur wird mit dem Entwurf öffentlich: im Dialog zeigen (Häkchen nennt sie)
  const gravur = String(hooks.getConfig?.()?.text ?? '').replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, '').trim();
  $('#ew-ein-gravur').hidden = !gravur;
  $('#ew-ein-gravur-text').textContent = gravur ? `„${gravur}“` : '';
  // Bild: zuerst die Momentaufnahme der Bühne, dann das gerahmte Galerie-Bild (genau dieses wird eingereicht)
  const img = $('#ew-ein-bild');
  const schnell = hooks.getThumb?.() || '';
  img.hidden = !schnell; if (schnell) img.src = schnell;
  d.showModal();
  if (user.emailVerified) $('#ew-ein-t').focus();
  const warte = einBild = Promise.resolve(hooks.getBild?.() || '').catch(() => '');
  const fertig = await warte;
  if (d.open && einBild === warte && fertig) { img.src = fertig; img.hidden = false; }
}
async function einreichen(ev) {
  ev.preventDefault();
  const t = $('#ew-ein-t').value.trim(), b = $('#ew-ein-b').value.trim(), a = $('#ew-ein-a').value.trim();
  if (t.length < 2 || t.length > 60) { einFehler('Bitte gib deinem Entwurf einen Titel (2 bis 60 Zeichen).'); $('#ew-ein-t').focus(); return; }
  if (b.length > 200) { einFehler('Die Beschreibung darf höchstens 200 Zeichen lang sein.'); $('#ew-ein-b').focus(); return; }
  if (a.length < 2 || a.length > 30) { einFehler('Bitte gib einen Anzeigenamen an (2 bis 30 Zeichen).'); $('#ew-ein-a').focus(); return; }
  if (!$('#ew-ein-ok').checked) { einFehler('Bitte bestätige die Teilnahmebedingungen.'); $('#ew-ein-ok').focus(); return; }
  const btn = $('#ew-ein-submit');
  btn.disabled = true; einFehler('');
  const alt = btn.textContent; btn.textContent = 'Wird eingereicht …';
  let design;
  const bild = (await einBild) || '';   // gerahmtes Galerie-Bild (ist es noch nicht fertig, wird kurz gewartet)
  try { design = await hooks.getDesign(); } catch (err) { design = null; einFehler(err?.message || 'Das Design ließ sich gerade nicht speichern – bitte versuch es noch einmal.'); }
  const r = design ? await api('/api/galerie/einreichen', { method: 'POST', body: { config: design.config, titel: t, beschreibung: b, alias: a, einverstanden: true, ...(bild ? { bild } : {}) } }) : null;
  btn.disabled = false; btn.textContent = alt;
  if (!r) return;
  if (r.status === 401) { $('#ew-ein-modal').close(); openLogin('Deine Anmeldung ist abgelaufen – bitte melde dich neu an.', () => einreichenOeffnen()); return; }
  if (!r.ok) {
    einFehler(r.error);
    const feld = { titel: '#ew-ein-t', beschreibung: '#ew-ein-b', alias: '#ew-ein-a', einverstanden: '#ew-ein-ok' }[r.feld];
    if (feld) $(feld).focus();
    return;
  }
  $('#ew-ein-done-text').textContent = `Danke! „${r.eintrag?.titel || t}“ wartet jetzt auf unsere Freigabe. Wir schauen ihn uns an und geben dir per Mail Bescheid, sobald er in der Galerie steht. Den Stand siehst du im Konto unter „Meine Entwürfe in der Galerie“.`;
  $('#ew-ein-form').hidden = true; $('#ew-ein-done').hidden = false;
  $('#ew-ein-t').value = ''; $('#ew-ein-b').value = ''; $('#ew-ein-ok').checked = false; einBild = null;
  $('#ew-ein-done-close').focus();
}

// ---------------------------------------------------------------------------
// Konto: „Meine Entwürfe in der Galerie“ (auth.js meldet das Öffnen des Kontos mit ovju:konto)
// ---------------------------------------------------------------------------
const STATUS_ICON = { wartet: '⏳', frei: '✅', abgelehnt: '✖️', versteckt: '🙈' };
async function kontoRender() {
  const box = $('#acc-galerie');
  if (!box || !getUser()) return;
  const r = await api('/api/galerie/meine');
  if (!r.ok) { box.hidden = true; return; }
  const eig = r.eintraege || [];
  box.hidden = false;
  // eigene Seite mit allen freigegebenen Entwürfen (/von/<Kennung>) — mit Teilnahme am Empfehlungsprogramm zählt sie wie der eigene Link
  const seite = r.seite?.url ? `<p class="tiny ew-acc-seite" style="text-align:left">🔗 Deine Seite mit allen freigegebenen Entwürfen: <a href="${esc(r.seite.url)}" data-ew-acc-seite>${esc(location.host + r.seite.url)}</a>
      · <button type="button" class="linkbtn" data-ew-share-von="${esc(r.seite.url.split('/').pop())}" data-name="${esc(r.seite.name || '')}">${TEILEN_ICON}Teilen</button>${r.empfehlung ? '<br>Teilst du sie oder einen Entwurf, zählt der Link wie dein Empfehlungslink („Empfehlen &amp; verdienen“ unten).' : ''}</p>` : '';
  box.innerHTML = `<h3>🖼️ Meine Entwürfe in der Galerie</h3>${seite}` + (eig.length ? eig.map((e) => `
    <div class="acc-order ew-acc" data-ew-acc="${esc(e.id)}">
      ${e.bild ? `<img src="${esc(e.bild)}" alt="" width="48" height="48" loading="lazy" data-ew-img>` : platzhalterHTML(null)}
      <div class="ew-acc-main"><b>${esc(e.titel)}</b><br><small>${STATUS_ICON[e.status] || ''} ${esc(e.statusText)} · ♥ ${e.likes} · ${e.bestellt}-mal bestellt · als „${esc(e.alias || '')}“</small>
        ${(e.status === 'abgelehnt' || e.status === 'versteckt') && e.ablehnGrund ? `<br><small class="warn-msg">Grund: ${esc(e.ablehnGrund)}</small>` : ''}</div>
      <div class="ew-acc-btns">
        ${e.teilenUrl ? `<button type="button" class="linkbtn" data-ew-acc-share="${esc(e.id)}">${TEILEN_ICON}Teilen</button> <button type="button" class="linkbtn" data-ew-acc-open="${esc(e.id)}">Ansehen</button>` : ''}
        <button type="button" class="linkbtn" data-ew-acc-weg="${esc(e.id)}" data-titel="${esc(e.titel)}">Zurückziehen</button>
      </div>
    </div>`).join('') : '<p class="tiny" style="text-align:left">Noch keine Entwürfe. Gefällt dir eine Vase, die du gestaltet hast? Im Konfigurator unter „↗ Design-Code“ → „In der Galerie zeigen“ – andere können sie dann liken und direkt bestellen.</p>') +
    (eig.length ? '<p class="tiny" style="text-align:left">Weitere Entwürfe zeigst du im Konfigurator unter „↗ Design-Code“ → „In der Galerie zeigen“. Zurückziehen löscht den Eintrag; Bestellungen bleiben.</p>' : '');
  bildFallback(box);
}
async function zurueckziehen(id, titel) {
  if (!confirm(`„${titel}“ aus der Galerie zurückziehen? Der Eintrag samt Herzen wird gelöscht; Bestellungen bleiben.`)) return;
  const r = await api(`/api/galerie/${encodeURIComponent(id)}/zurueckziehen`, { method: 'POST', body: {} });
  if (!r.ok) { alert(r.error); return; }
  liste = liste.filter((x) => x.id !== id);
  render();
  kontoRender();
}

// ---------------------------------------------------------------------------
// Desktop-Startseite (js/ss-designs.js: „Beliebte Designs“, Sets, Suche) zeigt dieselben Einträge an anderer Stelle. Sie meldet sie hier
// an (galerieAnmelden) und nutzt dieselben Wege wie die Karten hier: Herz (nur angemeldet, bestätigt), Detail-Dialog (#ew-modal) und die
// Warenkorb-Zeile samt galerieId (galerieZeile — „unverändert bestellt“ zählt für den Entwurf und seine Provision). Nur Ergänzungen —
// am Handy und in der Galerie selbst ändert sich nichts. Änderungen am Herz meldet alleAktualisieren als Ereignis 'ovju:galerie-herz'.
// ---------------------------------------------------------------------------
const angemeldet = new Map();
export function galerieAnmelden(eintraege) { for (const e of Array.isArray(eintraege) ? eintraege : []) if (e?.id) angemeldet.set(e.id, e); }
export const galerieHerz = (id) => herz(id);
export function galerieDetail(id) { const e = finde(id); if (e) detailOeffnen(e); return !!e; }
/** Posten wie im Warenkorb (Produkt, Konfiguration, Farbe samt Namen wie im Konfigurator) — Preise über pricing.js */
export const galeriePosten = (e) => posten(e);
/**
 * Warenkorb-Zeile eines Eintrags wie „In den Warenkorb“ hier → { zeile } (Argumente für cart.js addToCart, mit galerieId) | { anfrage }
 * (Farbe nur auf Anfrage: Argumente für openAnfrage) | { fehler } (Produkt gesperrt, Farbe gibt es nicht mehr)
 */
export function galerieZeile(e) {
  const it = posten(e);
  if (!produktAktiv(it.product, getPricing())) return { fehler: 'Dieses Produkt ist gerade nicht bestellbar.' };
  const c = farbeVon(e);
  if (!c) return { fehler: `Die Farbe von „${e.titel}“ gibt es gerade nicht – über „Anpassen“ kannst du eine andere wählen.` };
  const anf = itemAnfrageFarbe(it);
  if (anf) return { anfrage: { anlass: 'farbe', farbe: anf.farbe, schrift: anf.schrift, code: e.code } };
  return { zeile: { config: e.config, code: e.code, color: it.color, colorName: it.colorName, colorHex: c.hex || '#cccccc', thumb: e.bild, galerieId: e.id } };
}

// ---------------------------------------------------------------------------
export function initGalerie(opts = {}) {
  hooks = opts;
  if (!$('#entwuerfe')) return;
  document.addEventListener('click', (ev) => {
    const t = ev.target.closest?.('[data-ew-like],[data-ew-cart],[data-ew-anpassen],[data-ew-share],[data-ew-open],[data-ew-sort],[data-galerie-einreichen],[data-ew-acc-share],[data-ew-acc-weg],[data-ew-acc-open],[data-ew-sprung],[data-ew-von],[data-ew-alle],[data-ew-share-von],[data-ew-acc-seite]');
    if (!t) return;
    const d = t.dataset;
    // „Mehr von …“: auf der Seite filtern (kein Neuladen — das 3D-Studio bleibt); Strg/Cmd-Klick öffnet die Ersteller-Seite wie ein Link
    if (d.ewVon) { if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return; ev.preventDefault(); const e = liste.find((x) => x.ersteller === d.ewVon) || offen; return filterSetzen(d.ewVon, { name: e?.von || '' }); }
    // „Alle Entwürfe zeigen“ (Ersteller-Filter aufheben): verspricht alle — nicht wieder einklappen
    if (t.hasAttribute('data-ew-alle')) { aufgeklappt = true; return filterSetzen(null); }
    if (d.ewShareVon) return teilenVon(d.ewShareVon, d.name || filterVon?.name || '', t);
    if (t.hasAttribute('data-ew-acc-seite')) { if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return; ev.preventDefault(); $('#account-modal')?.close(); return filterSetzen(t.getAttribute('href').split('/').pop()); }
    // Fußzeile, Hinweis im Konfigurator: auf der Seite springen statt neu zu laden (das 3D-Studio bliebe sonst nicht erhalten)
    if (t.hasAttribute('data-ew-sprung')) { if (!$('#entwuerfe')?.hidden) { ev.preventDefault(); zumBereich(); } return; }
    if (d.ewLike) return herz(d.ewLike);
    if (d.ewCart) return inDenWarenkorb(d.ewCart);
    if (d.ewAnpassen) return anpassen(d.ewAnpassen);
    if (d.ewShare) return teilen(d.ewShare, t);
    if (d.ewOpen) { const e = finde(d.ewOpen); if (e) detailOeffnen(e); return; }
    if (d.ewSort) { if (d.ewSort !== sortierung) { sortierung = d.ewSort === 'neu' ? 'neu' : 'beliebt'; laden({ neu: true }); } return; }
    if (t.hasAttribute('data-galerie-einreichen')) return einreichenOeffnen();
    if (d.ewAccShare) return teilen(d.ewAccShare, t);
    if (d.ewAccWeg) return zurueckziehen(d.ewAccWeg, d.titel || '');
    if (d.ewAccOpen) {
      $('#account-modal')?.close();
      api(`/api/galerie/${encodeURIComponent(d.ewAccOpen)}`).then((r) => { if (r.ok) { zumBereich(); detailOeffnen(r.eintrag); } else showToast(r.error, 4000); });
    }
  });
  $('#ew-mehr')?.addEventListener('click', () => laden());
  $('#ew-auf')?.addEventListener('click', aufklappen);
  // Spaltenzahl ändert sich (Fenster gezogen, Tablet gedreht): eingeklappt die erste Reihe neu bemessen
  addEventListener('resize', () => { if (!aufgeklappt && liste.length && spalten() !== klappeSpalten) klappe(); }, { passive: true });
  $('#ew-m-close')?.addEventListener('click', detailSchliessen);
  $('#ew-modal')?.addEventListener('close', () => {
    offen = null;
    const u = new URL(location.href);
    if (u.searchParams.has('entwurf')) { u.searchParams.delete('entwurf'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); }
  });
  $('#ew-ein-form')?.addEventListener('submit', einreichen);
  $('#ew-ein-close')?.addEventListener('click', () => $('#ew-ein-modal').close());
  $('#ew-ein-cancel')?.addEventListener('click', () => $('#ew-ein-modal').close());
  $('#ew-ein-done-close')?.addEventListener('click', () => $('#ew-ein-modal').close());
  $('#ew-ein-modal')?.addEventListener('input', () => { if (!$('#ew-ein-err').hidden && getUser()?.emailVerified) einFehler(''); });
  window.addEventListener('ovju:konto', () => kontoRender());
  window.addEventListener('ovju:angemeldet', () => neuLaden());
  window.addEventListener('ovju:abgemeldet', () => neuLaden());
  // Aktion beginnt/endet (aktion.js): Kartenpreise neu zeichnen
  onAktionEnde(() => render());
  const vonStart = (new URL(location.href).searchParams.get('von') || '').trim().toUpperCase();
  if (/^[A-Z0-9]{8}$/.test(vonStart)) filterVon = { kennung: vonStart, name: '', anzahl: 0, eigene: false };
  laden({ neu: true }).then(async () => {
    if (filterVon) { zumBereich(); if (filterVon.ref) empfehlungAusLink(filterVon.ref); }
    const ausLink = await ausAdresse();
    // /entwuerfe (Link aus Mails, sozialen Netzwerken, von anderen Seiten): direkt zum Bereich
    if (!ausLink && /^\/entwuerfe\/?$/.test(location.pathname)) zumBereich();
  });
}
