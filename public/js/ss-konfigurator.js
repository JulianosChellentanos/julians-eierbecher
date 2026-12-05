// formsam — Startseite: Konfigurator (Abschnitt 5, #konfigurator / #gestalten) — Team konfigurator, am Handy Team a.
// Lädt auf allen Breiten (js/startseite.js importiert es und ruft einmal init(kontext) auf; Fehler hier halten die anderen Teile nicht auf).
// Es gibt EINEN Konfigurator (app.js) für Handy und Desktop — dieses Modul baut nichts nach, es ordnet nur an und ergänzt:
//   • Form-Kacheln (01 Form): Grundformen des Shops mit den echten Höhen der formsam-Entwürfe (studio-designs.js); ein Klick übernimmt nur
//     die Grundform (Ereignis „ovju:form“ → app.js: Form, Höhe, Breite; Oberfläche, Farbe und Gravur bleiben). Mini-Vase als SVG aus dem
//     echten Profil (geometry.js); gerenderte Bilder von Team bilder (/img/startseite/form-*.webp), sobald #ss-k-formen data-bilder="an" trägt
//   • Werte rechts in den Schritt-Köpfen, Zusammenfassung und Maße in der Infoleiste der Live-Vorschau, „Vorschau vereinfacht“ nur, wenn die
//     Vorschau wirklich gröber rechnet als die Druckdatei (Handy und Tablet ≤ 980 px beim Laden: quality 0,55; Gehämmert und Voronoi: eigenes,
//     feineres Druck-Raster — geometry.js/voronoi-shell.js exportRes)
//   • Lieferzeit am Preis („zzgl. Versand · Lieferung in 5–8 Werktagen“, je Farbe wie Warenkorb und Server: pricing.js itemLieferzeit)
//   • „Mehr Optionen“ je Schritt (Feinregler, aria-expanded), Gravurfeld immer offen (der Haken entfällt, er folgt dem Text)
//   • Preis und Kaufknopf immer im Blick: die kompakte Preisleiste #cta-mini (app.js hält Preis, Versand und Knopf aktuell) klebt unten,
//     solange der Konfigurator zu sehen ist und „In den Warenkorb“ des Preisbereichs nicht (am Handy statt dessen die Preisleiste #mobile-bar)
//   • Handy (beim Laden bis 700 px): die Bedienung der alten Handy-Seite im neuen Design — js/ss-handy-konfigurator.js (Weiter-Knöpfe,
//     Ankunft auf der Bühne, Dreh-Hinweis, Gestalten-Leiste …), nur dort per import() geladen
// Stand des Designs: Ereignis „ovju:zustand“ (app.js renderPrices, dieselbe Position wie Preis und Lieferzeit); Auswahlknöpfe (aria-pressed)
// sofort aus dem DOM. Gestaltung: css/startseite-konfigurator.css (Handy: Block am Dateiende).
import { STUDIO_DESIGNS } from './studio-designs.js';
import { sampleProfile, PRODUCTS, PATTERNS } from './geometry.js';
import { getPricing, fmtPlus, colorByRef, colorSurcharge, itemLieferzeit, itemAnfrageFarbe, preiseGeladen } from './pricing.js';
import { esc, $, $$, ohneEmoji } from './startseite-daten.js';

const FINISH = { glanz: 'glänzend', metall: 'metallic' };
const VEREINFACHT_MUSTER = new Set(['gehaemmert', 'skelett']);   // Vorschau-Raster gröber als die Druckdatei (exportRes)
// = app.js IS_SMALL beim Laden: Vorschau mit quality 0,55 (ohne Fenster — node-Test — false)
const KLEIN = typeof matchMedia === 'function' && matchMedia('(max-width: 980px)').matches;
// = app.js IS_PHONE beim Laden: Handy-Bedienung (Reiter, Preisleiste #mobile-bar) — dazu js/ss-handy-konfigurator.js
const HANDY = typeof matchMedia === 'function' && matchMedia('(max-width: 700px)').matches;
// Reihenfolge und Höhen wie im Entwurf (Twist, Orbit, Flow, Drop, Column, Freiform) — Namen der Grundformen aus dem Shop (Warenkorb,
// Rechnung und Galerie nennen dieselben), Bilder nach den festen Namen von Team bilder (form-<studioId>.webp)
export const FORM_IDS = ['twist', 'orbit', 'flow', 'drop', 'column', 'own'];
export const cm = (mm) => `${(Math.round(mm) / 10).toLocaleString('de-DE', { maximumFractionDigits: 1 })}\u00a0cm`;
export const formName = (preset, product = 'vase') => (preset === 'eigene' ? 'Freiform' : PRODUCTS[product]?.presets[preset]?.label || '');
const dativ = (t) => String(t || '').replace(/\b(Werkt|T)age\b/g, '$1agen');   // wie cart.js data-lieferzeit="dativ"

/** Form-Kacheln: Grundform, Höhe, Breite (und Freiform-Linie) der formsam-Entwürfe — Name wie im Warenkorb, Maß = Höhe der Kachel */
export function formKachelDaten() {
  return FORM_IDS.map((id) => STUDIO_DESIGNS.find((d) => d.id === id))
    .filter((d) => d && (d.config.preset === 'eigene' || PRODUCTS.vase.presets[d.config.preset]))
    .map((d) => {
      const c = d.config, eigene = c.preset === 'eigene', name = formName(c.preset);
      return {
        id: d.id, preset: c.preset, name, mass: eigene ? 'Eigene Linie' : cm(c.height),
        // Name = sichtbarer Text + unsichtbare Ergänzung (Label im Namen): „Flasche, 18 cm hoch“, „Freiform, Eigene Linie ziehen“
        label: eigene ? `${name}, Eigene Linie ziehen` : `${name}, ${cm(c.height)} hoch`,
        // was ein Klick übernimmt (app.js „ovju:form“): Freiform nur die Linie (eine schon gezogene eigene bleibt), Höhe bleibt
        detail: eigene ? { preset: 'eigene', customPoints: c.customPoints } : { preset: c.preset, height: c.height, width: c.width ?? 1 },
        config: c,
      };
    });
}
/** „Vorschau vereinfacht“: nur, wenn die Vorschau gröber rechnet als die Druckdatei (Tablet-Qualität oder Gehämmert/Voronoi) */
export const vorschauVereinfacht = (pattern, klein = KLEIN) => !!klein || VEREINFACHT_MUSTER.has(pattern);
/** Lieferzeit am Preis: „ · Lieferung in 5–8 Werktagen“ (je Farbe, Farbschrift die längere) bzw. „ · Lieferzeit auf Anfrage“; geschützte
 *  Leerzeichen und ein Wortverbinder hinter dem Strich, damit die Angabe nicht mitten in „5–8 Werktagen“ bricht */
export function lieferText(it, anfrageFarbe = false) {
  if (!it) return '';
  const lz = anfrageFarbe || itemAnfrageFarbe(it) ? 'Lieferzeit auf Anfrage' : `Lieferung in ${dativ(itemLieferzeit(it))}`;
  return ` · ${lz.replace(/ /g, '\u00a0').replace(/–/g, '–\u2060')}`;
}

let item = null;        // letzter Stand aus „ovju:zustand“
let anfrage = false;
let geplant = false;

export function init() {
  const sek = $('#konfigurator');
  if (!sek || !$('#ss-k-formen')) return;
  sek.classList.add('ss-k');
  $('.stage', sek)?.classList.toggle('ss-k-klein', KLEIN);
  formKacheln();
  mehrOptionen();
  gravurFeld();
  offenHalten($('#vase-note'), (el) => !!el.textContent.trim());
  kaufLeiste();
  radNurMitStrg($('.stage', sek));
  szenenHoehe($('.stage', sek));
  vergleichRahmen($('.stage', sek));
  ohnePfeil($('#btn-order'));
  ohnePfeil($('#cta-mini-order'));
  // Farbige Emoji vor app.js-Texten (Druck-Ampel, Gravur-Sperre, Aktion, Hinweise) am Desktop weg — Designsystem: nur dünne Linien-Icons
  // (auch der Bedien-Hinweis auf Tablets „☝️ Mit einem Finger drehen …“)
  for (const el of [$('#print-badge'), $('#text-warn'), $('#price-aktion'), $('#price-aktion-hint'), $('#vase-note'), $('.ew-konfig-hinweis', sek), $('.linkbtn[data-open-code="show"]', sek), $('.stage-hint .sh-mob', sek)]) ohneEmoji(el);
  window.addEventListener('ovju:zustand', (e) => { item = e.detail?.item || null; anfrage = !!e.detail?.anfrage; planen(); });
  gravurSprung();
  if (HANDY) import('./ss-handy-konfigurator.js').then((m) => m.init()).catch((err) => console.error('Konfigurator am Handy:', err));
  // Auswahl (aria-pressed), Maße, Höhe und Druck-Ampel ändern sich teils vor dem nächsten Preis-Stand → sofort nachziehen
  new MutationObserver(planen).observe($('.config-grid', sek), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-pressed'] });
  preiseGeladen.then(planen);
  planen();
}

/** Mehrere Änderungen in einem Zug → einmal aktualisieren (Mikrotask statt Bildwechsel: auch bei langsamer 3D-Bühne sofort) */
function planen() {
  if (geplant) return;
  geplant = true;
  queueMicrotask(() => { geplant = false; aktualisieren(); });
}

/** Werte aus dem Stand: Auswahl sofort aus den Knöpfen, der Rest aus dem letzten Preis-Stand von app.js */
function stand() {
  const c = item?.config || {};
  const sw = $('#swatches .swatch[aria-pressed="true"]');
  return {
    preset: $('#preset-row .preset-btn[aria-pressed="true"]')?.dataset.preset || c.preset || '',
    pattern: $('.pattern-btn[data-pattern][aria-pressed="true"]')?.dataset.pattern || c.pattern || '',
    hoehe: parseFloat($('#s-height')?.value) || c.height || 0,
    farbe: sw?.dataset.id || item?.color || '',
    farbName: sw?.dataset.name || item?.colorName || '',
    text: String(c.text ?? '').trim(),
  };
}

function setzeText(el, t) { if (el && el.textContent !== t) el.textContent = t; }

function aktualisieren() {
  const s = stand();
  // Die Kacheln sind Vasenformen; ist (nach Freischalten im Admin) ein anderes Produkt gewählt, gelten wieder dessen Form-Knöpfe
  const produkt = item?.product || 'vase';
  $('#konfigurator')?.classList.toggle('ss-k-andere-form', produkt !== 'vase');
  // 01 Form: aktive Kachel mit der Höhe, die die Vase gerade hat (Kopf, Infoleiste und Preis rechnen mit ihr; ein Klick darauf ändert
  // nichts); die übrigen zeigen die Höhe, die ein Klick übernimmt. Der Name der Kachel folgt dem sichtbaren Text (Label im Namen, kein
  // aria-label): nur die Zahl wechselt
  for (const b of $$('#ss-k-formen .ss-k-form')) {
    const an = b.dataset.preset === s.preset;
    if (b.getAttribute('aria-pressed') !== String(an)) b.setAttribute('aria-pressed', String(an));
    const k = kachelDaten.find((x) => x.id === b.dataset.id);
    if (!k || k.preset === 'eigene') continue;
    const h = an && s.hoehe ? s.hoehe : k.config.height;
    setzeText($('.ss-k-form-zahl', b), cm(h));
  }
  const form = s.preset ? `${formName(s.preset, produkt)}${s.hoehe ? ` · ${cm(s.hoehe)}` : ''}` : '';
  setzeText($('[data-ss-k-wert="form"]'), form);
  // 02 Oberfläche
  const muster = PATTERNS[s.pattern] || '';
  setzeText($('[data-ss-k-wert="muster"]'), muster);
  // 03 Gravur: Aufpreis aus /api/pricing
  const g = Math.max(0, Number(getPricing()?.gravur) || 0);
  setzeText($('[data-ss-k-wert="gravur"]'), g > 0 ? fmtPlus(g) : '');
  // 04 Farbe: Name · Finish · Aufpreis
  const f = colorByRef(s.farbe, s.farbName), sur = colorSurcharge(s.farbe, s.farbName);
  const farbe = s.farbName ? [s.farbName, FINISH[f?.finish] || '', sur > 0 ? fmtPlus(sur) : ''].filter(Boolean).join(' · ') : '';
  setzeText($('[data-ss-k-wert="farbe"]'), farbe);
  // Infoleiste der Vorschau
  const teile = [formName(s.preset, produkt), s.hoehe ? cm(s.hoehe) : '', muster, s.farbName, s.text ? 'mit Gravur' : ''].filter(Boolean);
  setzeText($('#ss-k-zusammen'), teile.join(' · '));
  setzeText($('#ss-k-masse'), $('#dim-info')?.textContent.trim() || '');
  const vereinfacht = $('#ss-k-vereinfacht');
  if (vereinfacht) {
    const an = vorschauVereinfacht(s.pattern);
    vereinfacht.hidden = !an;
    vereinfacht.title = KLEIN
      ? 'Auf kleineren Bildschirmen rechnet die Vorschau mit gröberem Raster als die Druckdatei. Form und Maße stimmen.'
      : 'Bei dieser Oberfläche rechnet die Vorschau mit gröberem Raster als die Druckdatei. Form und Maße stimmen, feine Kanten wirken weicher.';
  }
  // Lieferzeit am Preis (Körperfarbe, bei Farbschrift die längere; „auf Anfrage“ wie Kaufknopf und Preis-Hinweis)
  const ship = $('#price-ship');
  if (ship && item && getPricing()) {
    const t = lieferText(item, anfrage);
    if (ship.dataset.ssKLiefer !== t) ship.dataset.ssKLiefer = t;
  }
}

// ---------------------------------------------------------------------------
// 01 Form: Kacheln
// ---------------------------------------------------------------------------
function silhouette(k, idx) {
  const cfg = k.config, eigene = cfg.preset === 'eigene';
  const points = eigene ? cfg.customPoints : PRODUCTS.vase.presets[cfg.preset]?.points;
  if (!Array.isArray(points)) return '';
  const H = cfg.height || 180, W = 48, VH = 60, mmPx = 52 / 180;       // gleicher Maßstab für alle Kacheln: 18 cm = 52 px
  const h = H * mmPx, rx = 45 * (cfg.width || 1) * mmPx, cx = W / 2, unten = VH - 4;
  const prof = sampleProfile(points, 28);
  let p = '';
  prof.forEach(([t, r], i) => { p += `${i ? 'L' : 'M'}${(cx + r * rx).toFixed(1)} ${(unten - t * h).toFixed(1)} `; });
  for (let i = prof.length - 1; i >= 0; i--) p += `L${(cx - prof[i][1] * rx).toFixed(1)} ${(unten - prof[i][0] * h).toFixed(1)} `;
  const id = `ss-k-verlauf-${idx}`;
  return `<svg viewBox="0 0 ${W} ${VH}" aria-hidden="true" focusable="false"><defs><linearGradient id="${id}" x1="0" x2="1" y1="0" y2="0.25">`
    + `<stop offset="0" stop-color="#efe8dc"/><stop offset=".5" stop-color="#d3c6b2"/><stop offset="1" stop-color="#a99a83"/></linearGradient></defs>`
    + `<ellipse cx="${cx}" cy="${unten + 1}" rx="${(rx * 0.95).toFixed(1)}" ry="2" fill="#1c1b19" opacity=".08"/>`
    + `<path d="${p}Z" fill="url(#${id})"/></svg>`;
}

let kachelDaten = [];
function formKacheln() {
  const box = $('#ss-k-formen');
  const kacheln = formKachelDaten();
  kachelDaten = kacheln;
  // Gerenderte Mini-Vasen (/img/startseite/form-<id>.webp, 2× und -1x), wenn #ss-k-formen data-bilder="an" trägt (index.html, seit der
  // Zusammenführung an); die SVG-Silhouette aus dem echten Profil bleibt der Rückfall, falls ein Bild fehlt
  const bilder = box.dataset.bilder === 'an';
  box.innerHTML = kacheln.map((k, i) => {
    const bild = bilder ? `<img src="/img/startseite/form-${esc(k.id)}-1x.webp" srcset="/img/startseite/form-${esc(k.id)}-1x.webp 1x, /img/startseite/form-${esc(k.id)}.webp 2x" alt="" width="48" height="60" loading="lazy" decoding="async">` : '';
    // Name aus dem sichtbaren Text (Label im Namen, kein aria-label): „Flasche“ + „,“ + „18 cm“ + „ hoch“ — Komma und „hoch“ bzw. „ziehen“
    // nur für Screenreader („Flasche, 18 cm hoch“, „Freiform, Eigene Linie ziehen“)
    const nach = k.preset === 'eigene' ? ' ziehen' : ' hoch';
    return `<button type="button" class="ss-k-form" data-preset="${esc(k.preset)}" data-id="${esc(k.id)}" aria-pressed="false">`
      + `<span class="ss-k-form-bild">${silhouette(k, i)}${bild}</span><span class="ss-k-form-name">${esc(k.name)}<span class="ss-unsichtbar">,</span></span>`
      + `<span class="ss-k-form-mass"><span class="ss-k-form-zahl">${esc(k.mass)}</span><span class="ss-unsichtbar">${nach}</span></span></button>`;
  }).join('');
  box.addEventListener('click', (e) => {
    const knopf = e.target.closest('.ss-k-form');
    const k = kacheln.find((x) => x.id === knopf?.dataset.id);
    if (!k) return;
    // Die gewählte Form noch einmal anklicken ändert nichts (sonst sprängen Höhe und Preis auf das Maß der Kachel zurück)
    if (knopf.getAttribute('aria-pressed') === 'true') return;
    window.dispatchEvent(new CustomEvent('ovju:form', { detail: k.detail }));
    planen();
  });
  // Bild geladen → Silhouette weg; Bild fehlt → Bild weg, Silhouette bleibt (load/error steigen nicht auf: Erfassungsphase)
  box.addEventListener('load', (e) => { if (e.target.tagName === 'IMG') e.target.closest('.ss-k-form-bild')?.classList.add('mit-bild'); }, true);
  box.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
}

// ---------------------------------------------------------------------------
// „Mehr Optionen“ je Schritt
// ---------------------------------------------------------------------------
function mehrOptionen() {
  for (const b of $$('#konfigurator .ss-k-mehr')) {
    const ziel = document.getElementById(b.getAttribute('aria-controls'));
    if (!ziel) { b.hidden = true; continue; }
    b.addEventListener('click', () => {
      const auf = b.getAttribute('aria-expanded') !== 'true';
      b.setAttribute('aria-expanded', String(auf));
      ziel.classList.toggle('ss-k-offen', auf);   // Fokus bleibt auf dem Knopf (Aufklapp-Muster); der Inhalt folgt direkt danach
    });
  }
}

// ---------------------------------------------------------------------------
// 03 Gravur: Feld immer offen; der Haken (#c-gravur, am Desktop ausgeblendet) folgt dem Text — Preis und Bestellung hängen wie bisher am
// Text (app.js: state.text aus dem Feld; ohne Text keine Gravur, kein Aufpreis)
// ---------------------------------------------------------------------------
function gravurFeld() {
  const opts = $('#gravur-options'), feld = $('#i-text'), haken = $('#c-gravur');
  if (!opts || !feld) return;
  offenHalten(opts, () => true);
  feld.placeholder = 'Name oder kurzer Text';
  const folgen = () => { if (haken) haken.checked = !!feld.value.trim(); };
  feld.addEventListener('input', folgen);
  folgen();
}

/** Sprungziel #gestalten-gravur (z. B. Banner „persönliche Gravur“): Schritt 03 unter dem Kopf, Fokus ins Gravurfeld */
function gravurSprung() {
  const fokus = () => setTimeout(() => $('#i-text')?.focus({ preventScroll: true }), 0);
  if (location.hash === '#gestalten-gravur') fokus();
  window.addEventListener('hashchange', () => { if (location.hash === '#gestalten-gravur') fokus(); });
  // derselbe Link ein zweites Mal ändert die Adresse nicht (kein hashchange)
  document.addEventListener('click', (e) => { if (e.target.closest?.('a[href$="#gestalten-gravur"]') && location.hash === '#gestalten-gravur') fokus(); });
}

/** Ein Element, das app.js/mobile.js per hidden ausblenden (Gravur-Optionen ohne Haken, Vasen-Hinweis außerhalb des Form-Reiters), sichtbar
 *  halten, solange bedingung(el) gilt — auf allen Breiten: am Desktop stehen alle Schritte zugleich da, am Handy ist das Gravurfeld wie dort
 *  immer offen und der Vasen-Hinweis steht in seiner Kapsel (js/ss-handy-konfigurator.js) */
function offenHalten(el, bedingung) {
  if (!el) return;
  const pruefen = () => { if (el.hidden && bedingung(el)) el.hidden = false; };
  new MutationObserver(pruefen).observe(el, { attributes: true, attributeFilter: ['hidden'], childList: true, characterData: true, subtree: true });
  pruefen();
}

// ---------------------------------------------------------------------------
// Preis und Kaufknopf immer im Blick
// ---------------------------------------------------------------------------
function kaufLeiste() {
  const mini = $('#cta-mini'), kauf = $('#btn-order'), grid = $('#konfigurator .config-grid');
  if (!mini || !kauf || !grid || !('IntersectionObserver' in window)) return;
  // Marke am Panel-Ende (dort, wo die Leiste ohne Kleben stünde): ist sie im Bild, läge die Leiste über dem Produkthinweis und wiederholte
  // Preis und Knopf direkt unter dem Preisbereich → dann aus. Höhe 0, im Panel-Fluss neutral (Abstand wie die Leiste: −36 px gegen den gap)
  let ende = $('#ss-k-panel-ende');
  if (!ende) { ende = document.createElement('div'); ende.id = 'ss-k-panel-ende'; ende.className = 'ss-k-panel-ende'; ende.setAttribute('aria-hidden', 'true'); mini.before(ende); }
  let kaufSichtbar = true, gridSichtbar = false, endeUnten = true;
  const setze = () => {
    const an = gridSichtbar && !kaufSichtbar && endeUnten;
    mini.classList.toggle('ss-k-an', an);
    mini.inert = !an;
    mini.setAttribute('aria-hidden', String(!an));
  };
  // Oben verdeckt der klebende Kopf — in der einspaltigen Fassung (Tablet hochkant) zusätzlich die klebende Vorschau darüber. In niedrigen
  // Fenstern (bis 500 px hoch: Handy quer) klebt der Kopf nicht (--ss-kopf-oben 0) und die Vorschau steht neben den Schritten
  const stage = $('#konfigurator .stage');
  let io = null, oben = -1;
  const beobachten = () => {
    const kopf = parseInt(getComputedStyle(document.body).getPropertyValue('--ss-kopf-oben'), 10);
    const neu = (Number.isFinite(kopf) ? kopf : 84) + (matchMedia('(max-width: 860px) and (min-height: 501px)').matches && stage ? stage.offsetHeight : 0);
    if (neu === oben) return;
    oben = neu;
    io?.disconnect();
    io = new IntersectionObserver((eintraege) => {
      for (const e of eintraege) {
        if (e.target === kauf) kaufSichtbar = e.isIntersecting && e.intersectionRatio >= 0.6;
        else if (e.target === ende) endeUnten = !e.isIntersecting && e.boundingClientRect.top >= (e.rootBounds?.bottom ?? innerHeight);
        else gridSichtbar = e.isIntersecting;
      }
      setze();
    }, { rootMargin: `-${oben}px 0px 0px 0px`, threshold: [0, 0.6, 1] });
    io.observe(kauf); io.observe(grid); io.observe(ende);
  };
  beobachten();
  let warte = 0;
  addEventListener('resize', () => { clearTimeout(warte); warte = setTimeout(beobachten, 200); });
  addEventListener('ss:kopf', beobachten);   // js/startseite.js hat die Kopfhöhe neu gemessen (--ss-kopf-oben)
  // app.js (initPanelCta) setzt die Leiste beim Start und beim Wechsel über 981 px zurück — danach wieder den eigenen Stand
  matchMedia('(min-width: 981px)').addEventListener?.('change', () => setTimeout(setze, 0));
  setTimeout(setze, 0);
}

/**
 * Mausrad über der Live-Vorschau: Die Bühne klebt neben den Schritten und nimmt die halbe Breite ein — zoomte sie mit jedem Radschritt
 * (OrbitControls), bliebe die Seite dort stehen. Am Desktop scrollt das Rad deshalb die Seite; Zoomen mit Strg (bzw. ⌘) + Rad und mit
 * der Zwei-Finger-Geste des Trackpads (kommt als Rad mit ctrlKey). Im Vollbild (Tablet) zoomt das Rad wie bisher. Der Hörer sitzt in der
 * Erfassungsphase an der Bühne: stopPropagation hält das Ereignis von der 3D-Fläche fern, ohne preventDefault scrollt der Browser normal.
 */
function radNurMitStrg(stage) {
  if (!stage) return;
  stage.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey || stage.classList.contains('stage-full')) return;
    e.stopPropagation();
  }, { capture: true, passive: true });
  const hinweis = $('.sh-desk', stage);
  if (hinweis) hinweis.textContent = 'Ziehen zum Drehen · Strg + Mausrad zum Zoomen';
  const flaeche = $('#viewer', stage);
  if (flaeche) flaeche.setAttribute('aria-label', '3D-Vorschau deiner Vase – ziehen zum Drehen, Strg und Mausrad zum Zoomen');
}

/**
 * Szenen-Chips auf der Bühne: passen sie nicht in eine Zeile (schmale Vorschau, Handy quer), brechen sie um, statt am Rand angeschnitten
 * zu werden. Druck-Ampel, Öffnungs-Warnung und Szenenbilder stehen darunter — ihre Lage folgt der tatsächlichen Höhe der Chips
 * (--ss-k-szenen-h an der Bühne, css/startseite-konfigurator.css; eine Zeile 36 px, ausgeblendete Chips 0)
 */
function szenenHoehe(stage) {
  const chips = stage && $('#scene-chips', stage);
  if (!chips || typeof ResizeObserver !== 'function') return;
  new ResizeObserver(() => stage.style.setProperty('--ss-k-szenen-h', `${chips.offsetHeight}px`)).observe(chips);
}

/**
 * Größenvergleich (Chip, app.js): Die Skizze steht zwischen den Bedienelementen der Bühne — Höhe der Infoleiste und der Öffnungs-Warnung
 * → --ss-k-info-h und --ss-k-warn-h an der Bühne (css/startseite-konfigurator.css .gv-bild). Ausgeblendet (Höhe 0) bleibt der letzte Wert.
 */
function vergleichRahmen(stage) {
  if (!stage || typeof ResizeObserver !== 'function') return;
  for (const [el, name] of [[$('.ss-k-info', stage), '--ss-k-info-h'], [$('#open-warn', stage), '--ss-k-warn-h']]) {
    if (el) new ResizeObserver(() => { if (el.offsetHeight) stage.style.setProperty(name, `${el.offsetHeight}px`); }).observe(el);
  }
}

/** „In den Warenkorb ↗“ → ohne Pfeil (Entwurf: reine Versalien); app.js schreibt den Text bei jeder Preisänderung neu */
function ohnePfeil(el) {
  if (!el) return;
  const weg = () => { const t = el.textContent; if (/\s*↗\s*$/.test(t)) el.textContent = t.replace(/\s*↗\s*$/, ''); };
  new MutationObserver(weg).observe(el, { childList: true, characterData: true, subtree: true });
  weg();
}
