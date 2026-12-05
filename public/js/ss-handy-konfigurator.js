// formsam — Startseite am Handy: Bedienung des Konfigurators im neuen Design (Team a, tmp-tests/redesign/handy-plan.md 4.1 und 10.3).
// Läuft nur, wenn die Seite bis 700 px breit geladen wurde (js/ss-konfigurator.js init → import()); dann gilt die bewährte Handy-Bedienung
// aus app.js/mobile.js (Reiter, Wischen, Haptik, Preisleiste #mobile-bar, Andocken body.konf-stuck, Vollbild mit Zurück-Taste). Dieses
// Modul ergänzt, was früher die alte Handy-Startseite (mobile-home.js, gelöscht am 05.12.2026) beitrug — gleiche Abläufe, neues Aussehen
// (css/startseite-konfigurator.css, Block „Handy“ am Ende):
//   • „Weiter: …“ am Ende jedes Reiters, im letzten „Fertig · In den Warenkorb“ bzw. „Fertig · Farbe anfragen“ (weiterKnoepfe) — Ziel ist
//     der Reiter-Anfang 12 px unter den angedockten Reitern (reiterAngedocktUnten: Kopf weg, Bühne 270 px)
//   • Höhe der Reiter → --ss-ka-reiter-h (Bühne und Reiter rollen am Ende des Konfigurators gemeinsam aus)
//   • Dreh-Hinweis (erst wenn die Bühne ≥ 0,9 s zu ≥ 60 % im Bild steht, 4 s; beim ersten Berühren endgültig weg) und Schutzstreifen
//     zwischen Szenen-Chips und Drehfläche; Toast-Abstimmung (erst die Bestätigung, dann die Geste; „Im Konfigurator bereit“ 1,8 s);
//     der aktive Szenen-Chip bleibt in der wischbaren Zeile sichtbar (buehne)
//   • Ankunft: #gestalten, #konfigurator (Hero, Kacheln, Suche, Galerie „Anpassen“, Design-Code — auch eingetippt, ovju:code-geladen) und der
//     Banner „Mit persönlicher Gravur“ landen auf der Bühne direkt unter dem Kopf; danach einmal nachführen, falls ein Layoutwechsel die
//     Landung verschoben hat (ohne Puls)
//   • Hinweis-Kapsel „Für Trockenblumen“ (aufklappbar, Volltext), Lieferzeit je Farbe als Zeile im Reiter Farbe, Download unter 360 px als
//     Textlink im Reiter Farbe, Linien-Icons in der Preisleiste, Name der 3D-Fläche je Eingabeart
//   • Preisleiste fährt unterhalb des Konfigurators aus (body.m-konf-out); Gestalten-Leiste #ss-gestalten-leiste (Nachfolger der Pille);
//     --ss-unten-h (Höhe der sichtbaren Leiste unten) und scroll-padding-bottom — Vertrag mit dem Kopf: body.ss-menue-offen,
//     body.ss-suche-offen, body.ss-kopf-weg (js/startseite.js)
import { buzz, activateTab } from './mobile.js';
import { $, $$, ohneEmoji, fokusSelbst, hervorheben, nachDemScrollen } from './startseite-daten.js';

const reduziert = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const offenerDialog = () => !!document.querySelector('dialog[open]');
const SVG = (d, extra = '') => `<svg class="ss-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"${extra}>${d}</svg>`;
export const ICON = {
  code: SVG('<path d="M6.8 3.8h10.4v16.4L12 16.4l-5.2 3.8z"/>'),
  download: SVG('<path d="M12 4v10.5"/><path d="m7.6 10.2 4.4 4.4 4.4-4.4"/><path d="M5 19.5h14"/>'),
  info: SVG('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.2"/><path d="M12 7.8v.1" stroke-width="2.2"/>'),
};
export const BEREIT = 'Im Konfigurator bereit';            // Toast nach der Übergabe eines Designs (statt „Dein Entwurf ist im Konfigurator bereit“)
const UEBERGABE = 'Dein Entwurf ist im Konfigurator bereit';

let sek, stage, grid, tabs, panel;

export function init() {
  sek = $('#konfigurator'); stage = $('#konfigurator .stage'); grid = $('#konfigurator .config-grid'); tabs = $('#mtabs'); panel = $('#konfigurator .panel');
  if (!sek || !stage || !grid || !tabs || !panel) return;
  document.body.classList.add('ss-ka');
  for (const ev of ['ss:kopf', 'resize']) addEventListener(ev, () => { kopfGemerkt = 0; });   // gemerkte Kopfhöhe verwerfen
  const teile = { reiterHoehe, weiterKnoepfe, hinweisKapsel, farbeZeilen, ohneZeichen, leisteIcons, buehne, drehHinweis, toast, ankunft, leisten, fotoKopf };
  for (const [name, f] of Object.entries(teile)) {
    try { f(); } catch (err) { console.error(`Konfigurator am Handy (${name}):`, err); }
  }
}

// ---------------------------------------------------------------------------
// Reiter: Höhe, Weiter-Knöpfe, Unterkante im angedockten Zustand
// ---------------------------------------------------------------------------
/** Höhe der Reiterleiste → --ss-ka-reiter-h: die Bühne trägt unten einen Rand in dieser Höhe, die Reiter holen ihn mit negativem Rand zurück —
 *  gleiche Lage im Fluss, aber Bühne und Reiter lösen sich am Ende des Konfigurators gemeinsam (sonst glitten die Reiter unter die Bühne) */
function reiterHoehe() {
  const setze = () => { const h = tabs.offsetHeight; if (h) sek.style.setProperty('--ss-ka-reiter-h', `${h}px`); };
  setze();
  if (typeof ResizeObserver === 'function') new ResizeObserver(setze).observe(tabs);
}

/**
 * Unterkante der Reiter im Fenster, wenn Bühne und Reiter angedockt sind (body.konf-stuck → der Kopf ist weg, body.ss-kopf-weg): Bühne
 * oben an der Safe-Area, so hoch wie --stage-h-stuck, darunter die Reiter. Mit dem Zielwert gerechnet, nicht mit der laufenden Lage —
 * so landet „Weiter“ aus dem vollen und aus dem angedockten Zustand gleich (Vertrag Kopf ↔ Konfigurator, handy-plan.md 10.3).
 */
export function reiterAngedocktUnten(leiste = tabs) {
  const p = document.createElement('div');
  p.style.cssText = 'position:absolute;left:0;top:0;width:1px;visibility:hidden;pointer-events:none;height:calc(env(safe-area-inset-top, 0px) + var(--stage-h-stuck))';
  document.body.appendChild(p);
  const h = p.getBoundingClientRect().height;
  p.remove();
  return h + leiste.offsetHeight;
}

/** Unterkante der Reiter im vollen Zustand (nicht angedockt): Kopf, Bühne in --stage-h-full, Reiter */
function reiterVollUnten() {
  const p = document.createElement('div');
  p.style.cssText = 'position:absolute;left:0;top:0;width:1px;visibility:hidden;pointer-events:none;height:var(--stage-h-full)';
  document.body.appendChild(p);
  const h = p.getBoundingClientRect().height;
  p.remove();
  return kopfHoehe() + h + tabs.offsetHeight;
}

/**
 * Scroll-Ziel für „Weiter“: Anfang des Schritts (Lage im Dokument) 12 px unter den Reitern. Gerechnet wird mit dem angedockten Zustand —
 * aber nur, wenn die Bühne bei diesem Ziel auch andockt (mobile.js: Wächter mehr als 48 px über dem Fenster, angedockt bleibt sie bis 20 px).
 * Auf kleinen Handys (320 × 568: Bühne voll 250, angedockt 240 px) liegt der Schritt so nah am Raster, dass das Ziel noch vor dem Andocken
 * liegt — dann bleiben Kopf und volle Bühne stehen, und der Schritt muss unter DIESEN Reitern beginnen (sonst lag sein Anfang 55 px darunter).
 * Der Inhalt springt beim Andocken nicht (das Panel bekommt die eingesparte Höhe als Rand), die Lage im Dokument gilt also in beiden Zuständen.
 */
function weiterZiel(oben) {
  const yA = Math.max(0, Math.round(oben - reiterAngedocktUnten() - 12));
  const w = $('.stage-sentinel', grid);
  if (!w) return yA;
  const unten = w.getBoundingClientRect().bottom + scrollY - yA;   // Unterkante des Wächters im Fenster beim Ziel
  const angedockt = unten < -48 || (document.body.classList.contains('konf-stuck') && unten <= -20);
  return angedockt ? yA : Math.max(0, Math.round(oben - reiterVollUnten() - 12));
}

/**
 * Am Ende jedes Reiters ein Umriss-Knopf über die ganze Breite „Weiter: Oberfläche →“ …, im letzten „Fertig · In den Warenkorb“ (derselbe
 * Weg wie der Knopf der Preisleiste) bzw. „Fertig · Farbe anfragen“ (body.farbe-anfrage; app.js renderVerfuegbarkeit schreibt .m-next-done
 * um). Reihenfolge und Namen folgen der Reiterleiste (mobile.js) — der Wechsel läuft über activateTab ohne dessen eigenen Sprung, danach
 * EIN absolutes Ziel: Reiter-Anfang 12 px unter den angedockten Reitern (sofort statt weich: ein weiches Scrollen lief auf belasteten Handys
 * noch, wenn die Nachkontrolle sprang, und addierte seinen Weg doppelt); nach dem Übergang der Bühne (0,38 s) einmal exakt nachsetzen.
 */
function weiterKnoepfe() {
  const reihe = () => $$('.mtab[data-tab]', tabs).map((b) => [b.dataset.tab, (b.textContent || '').replace(/^\s*\d+\s*/, '').trim()]);
  const malen = () => {
    const o = reihe();
    if (!o.length) return;
    for (const ctrl of $$('.ctrl[data-tab]', panel)) {
      let b = $(':scope > .m-next', ctrl);
      if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'm-next ss-ka-weiter'; ctrl.appendChild(b); }
      const i = o.findIndex(([k]) => k === ctrl.dataset.tab), naechster = i < 0 ? null : o[i + 1];
      b.hidden = i < 0; b.dataset.next = naechster ? naechster[0] : '';
      if (i < 0) continue;   // Reiter gerade nicht angeboten (Extras nur beim Eierbecher)
      const t = naechster ? `Weiter: ${naechster[1]} →` : document.body.classList.contains('farbe-anfrage') ? 'Fertig · Farbe anfragen' : 'Fertig · In den Warenkorb';
      if (b.textContent !== t) b.textContent = t;
      b.classList.toggle('m-next-done', !naechster);
    }
  };
  malen();
  new MutationObserver(malen).observe(tabs, { childList: true });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('.m-next');
    if (!b) return;
    if (!b.dataset.next) { $('#mb-cart')?.click(); return; }   // wie der Knopf der Preisleiste (mobile.js: Haptik + #btn-order)
    buzz();
    const naechster = b.dataset.next;
    activateTab(naechster, 'right', false, { springen: false });
    const ziel = () => { const c = $(`.ctrl[data-tab="${naechster}"]`, panel); return c ? weiterZiel(c.getBoundingClientRect().top + scrollY) : null; };
    const y = ziel();
    if (y === null) return;
    window.scrollTo({ top: y, behavior: 'instant' });
    setTimeout(() => { const y2 = ziel(); if (y2 !== null && Math.abs(scrollY - y2) > 4 && !offenerDialog()) window.scrollTo({ top: y2, behavior: 'instant' }); }, 600);
  });
}

// ---------------------------------------------------------------------------
// Panel: Hinweis-Kapsel, Lieferzeit je Farbe, Download unter 360 px
// ---------------------------------------------------------------------------
/** Rechtlicher Hinweis „Für Trockenblumen …“ als aufklappbare Kapsel nach den Reitern (Volltext darin; außerdem im Fuß und an der Kasse) */
function hinweisKapsel() {
  const note = $('#vase-note');
  if (!note || $('.ss-ka-hinweis', panel)) return;
  const det = document.createElement('details');
  det.className = 'm-note ss-ka-hinweis';
  det.innerHTML = `<summary>${ICON.info}<span class="ss-ka-hinweis-text">Für Trockenblumen · i. d. R. wasserfest</span><span class="ss-ka-hinweis-mehr">Details</span></summary>`;
  det.appendChild(note);
  // vor „Sonderwunsch?“ (hängt mobile.js ans Panel-Ende) — egal, ob das vorher oder nachher geschieht (die Reihenfolge legt am Handy ohnehin
  // order fest). „Zurücksetzen“ steht am Handy oben im Panel (mobile.js .m-reset-row) und zählt hier nicht
  panel.insertBefore(det, panel.querySelector(':scope > .m-angebot'));
  // mobile.js blendet #vase-note außerhalb des Form-Reiters aus — in der Kapsel steuert allein das Aufklappen
  note.hidden = false;
  new MutationObserver(() => { if (note.hidden) note.hidden = false; }).observe(note, { attributes: true, attributeFilter: ['hidden'] });
}

/**
 * Reiter Farbe: die Lieferzeit der gewählten Farbe (app.js schreibt sie in #farbe-lieferzeit in der Überschrift, die das Design ausblendet)
 * als ruhige Zeile unter den Farben — „Lieferzeit 5–8 Werktage“, „Lieferzeit auf Anfrage“ —, und unter 360 px der Download der Druckdatei
 * als Textlink (in der Preisleiste ist dort kein Platz für drei Knöpfe; nur, wenn der Download erlaubt ist: body.stl-aus blendet ihn aus)
 */
function farbeZeilen() {
  const farben = $('#swatches'), lz = $('#farbe-lieferzeit');
  if (!farben) return;
  if (lz && !$('#ss-ka-lieferzeit')) {
    const p = document.createElement('p');
    p.className = 'ss-ka-lieferzeit'; p.id = 'ss-ka-lieferzeit'; p.hidden = true;
    p.innerHTML = '<svg class="ss-i" aria-hidden="true" focusable="false"><use href="#ss-i-lieferung"/></svg><span></span>';
    farben.after(p);
    const text = $('span', p);
    const spiegeln = () => {
      const t = lz.textContent.replace(/^\s*(?:\p{Extended_Pictographic}\uFE0F?\s*)+/u, '').trim();
      if (text.textContent !== t) text.textContent = t;
      if (lz.title && p.title !== lz.title) p.title = lz.title;
      p.hidden = lz.hidden || !t;
    };
    new MutationObserver(spiegeln).observe(lz, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'title'] });
    spiegeln();
  }
  if (!$('#ss-ka-download')) {
    const p = document.createElement('p');
    p.className = 'ss-ka-download'; p.id = 'ss-ka-download';
    p.innerHTML = `<button type="button" class="linkbtn">${ICON.download}<span>Druckdatei (STL) herunterladen</span></button>`;
    ($('#ss-ka-lieferzeit') || farben).after(p);
    $('button', p).addEventListener('click', () => { buzz(); $('#btn-download')?.click(); });
  }
}

/**
 * Bedienelemente der Schritte ohne farbige Emoji (Designsystem): Verlauf „🌀 Spirale“, „⚡ Zickzack“ … nur mit Namen (auch die Zeichen ⋀ und
 * 〜 davor entfallen, damit alle vier gleich aussehen), Hinweis im Formen-Editor ohne ✏️, Freiform-Hinweis. Die Stil-Chips (🪙 🔨 🎨) blendet
 * das CSS aus (.sc-ic), ihre Namen und Aufpreise bleiben.
 */
function ohneZeichen() {
  for (const b of $$('.flow-btn', panel)) {
    const n = [...b.childNodes].find((x) => x.nodeType === 3 && x.nodeValue.trim());
    if (n) n.nodeValue = n.nodeValue.replace(/^\s*[^\p{L}\p{N}\s]+\uFE0F?\s*/u, '');
  }
  for (const el of [$('.editor-hint', panel), $('#eigene-note', panel), $('#skeleton-note', panel), $('#depth-note', panel), $('#style-hint', panel)]) ohneEmoji(el);
}

/** Preisleiste: Linien-Icons statt 🔖 / ⬇, Kaufknopf ohne „↗“, Aktionshinweis ohne 🔥 (Designsystem: keine farbigen Emoji) */
function leisteIcons() {
  const code = $('#mobile-bar .mb-code'), dl = $('#mb-download');
  if (code && !code.querySelector('svg')) code.innerHTML = ICON.code;
  if (dl && !dl.querySelector('svg')) dl.innerHTML = ICON.download;
  ohneEmoji($('#mb-sub'));
  const kauf = $('#mb-cart');
  if (kauf) {
    const weg = () => { const t = kauf.textContent; if (/\s*↗\s*$/.test(t)) kauf.textContent = t.replace(/\s*↗\s*$/, ''); };
    new MutationObserver(weg).observe(kauf, { childList: true, characterData: true, subtree: true });
    weg();
  }
}

// ---------------------------------------------------------------------------
// Bühne: Name der 3D-Fläche, Schutzstreifen, Dreh-Hinweis
// ---------------------------------------------------------------------------
function buehne() {
  // Name je Eingabeart (Barrierefreiheit E12): Finger am Handy, Maus/Trackpad in einem schmalen Fenster
  const flaeche = $('#viewer', stage);
  const finger = matchMedia('(pointer: coarse)').matches;
  if (flaeche) flaeche.setAttribute('aria-label', finger ? '3D-Vorschau deiner Vase – mit einem Finger drehen, mit zwei Fingern zoomen'
    : '3D-Vorschau deiner Vase – ziehen zum Drehen, Strg und Mausrad zum Zoomen');
  // Schutzstreifen unter und um die Szenen-Chips: ein knapp verfehlter Tipp dreht die Vase nicht, senkrechtes Wischen dort scrollt die Seite
  const chips = $('#scene-chips', stage);
  if (chips && !$('.m-chip-guard', stage)) {
    const g = document.createElement('div');
    g.className = 'm-chip-guard ss-ka-schutz'; g.setAttribute('aria-hidden', 'true');
    stage.insertBefore(g, chips);
  }
  // Aktiver Chip bleibt in der wischbaren Zeile sichtbar (frei vom 24-px-Verlauf rechts): Mit dem sechsten Chip („Größe“) läuft sie über —
  // ändert sich danach die Breite der Chips (Andocken 12 ↔ 10 px innen, Vollbild), stünde der aktive sonst halb unter dem Verlauf. Über
  // scrollLeft statt scrollIntoView (die Seite springt nicht); Chips mit border-box beobachtet, ihr Innenmaß ändert sich beim Andocken nicht
  if (chips && typeof ResizeObserver === 'function') {
    const sichtbar = () => {
      const a = $('.scene-chip.active', chips);
      if (!a || chips.scrollWidth <= chips.clientWidth) return;
      chips.scrollLeft = Math.min(Math.max(chips.scrollLeft, a.offsetLeft + a.offsetWidth + 24 - chips.clientWidth), a.offsetLeft);
    };
    const ro = new ResizeObserver(sichtbar);
    const beobachten = () => { ro.disconnect(); ro.observe(chips); $$('.scene-chip', chips).forEach((c) => ro.observe(c, { box: 'border-box' })); };
    beobachten();
    // neue Chips (app.js schreibt die Zeile) neu beobachten; jeder Wechsel des aktiven Chips (Klasse) holt ihn ins Bild
    new MutationObserver((m) => { if (m.some((x) => x.type === 'childList')) beobachten(); sichtbar(); })
      .observe(chips, { childList: true, subtree: true, attributeFilter: ['class'] });
  }
  // Randstreifen links und rechts (unsichtbar, über der 3D-Fläche): Die Bühne ist randlos — früher blieb neben ihr ein Rand (31 px), auf dem
  // der Daumen die Seite scrollte. Dort scrollt ein senkrechter Wisch die Seite weiter, gedreht wird in der Mitte (OrbitControls hört nur
  // auf der 3D-Fläche, der Streifen liegt daneben im DOM)
  if (flaeche && !$('.ss-ka-rand', stage)) {
    for (const seite of ['l', 'r']) {
      const r = document.createElement('div');
      r.className = `ss-ka-rand ss-ka-rand-${seite}`; r.setAttribute('aria-hidden', 'true');
      flaeche.after(r);
    }
  }
}

/**
 * Dreh-Hinweis: zeigen, sobald die Bühne ≥ 0,9 s zu ≥ 60 % im Bild steht (nicht beim bloßen Vorbeiscrollen), und nach jeder Ankunft über
 * „… gestalten“ (nach dem Toast); je 4 s, beim ersten Berühren der Vase sofort und endgültig weg. app.js blendet ihn 9 s nach dem Laden
 * aus — am Handy ist die Bühne dann meist noch gar nicht im Bild.
 */
function drehHinweis() {
  const hint = $('#stage-hint', stage), viewer = $('#viewer', stage);
  if (!hint) return;
  let beruehrt = false, gezeigt = false, timer = 0, verweilen = 0;
  const weg = () => { clearTimeout(timer); hint.classList.remove('ss-ka-zeigen'); };
  const zeigen = () => { if (beruehrt) return; hint.classList.add('ss-ka-zeigen'); clearTimeout(timer); timer = setTimeout(weg, 4000); };
  const io = new IntersectionObserver(([e]) => {
    clearTimeout(verweilen);
    if (gezeigt || beruehrt || e.intersectionRatio < 0.6) return;
    verweilen = setTimeout(() => { gezeigt = true; io.disconnect(); zeigen(); }, 900);
  }, { threshold: [0, 0.6] });
  io.observe(stage);
  addEventListener('ovju:studio-design', () => { if (beruehrt) return; weg(); setTimeout(zeigen, 2400); });   // Toast (1,8 s) zuerst, dann die Geste
  viewer?.addEventListener('pointerdown', () => { beruehrt = true; io.disconnect(); clearTimeout(verweilen); weg(); }, { passive: true });
}

/**
 * Toast der App-Shell (mobile.js showToast): Übergabe „Dein Entwurf ist im Konfigurator bereit“ → „Im Konfigurator bereit“ (1,8 s); solange
 * er steht, weicht der Dreh-Hinweis (body.ss-ka-toast) — erst Bestätigung, dann Geste, nie zwei Kapseln übereinander. Weg nach > 150 px
 * eigenem Scrollen (der Landungs-Scroll der ersten Sekunde zählt nicht) und wenn die Preisleiste geht (leisten). Emoji entfernt
 * js/startseite.js dialoge() (beobachtet #toast).
 */
function toast() {
  const t = $('#toast');
  if (!t) return;
  let gezeigt = false, y0 = null, timer = [];
  const leeren = () => { timer.forEach(clearTimeout); timer = []; y0 = null; };
  const weg = () => t.classList.remove('show');
  const sync = () => {
    if (t.textContent.trim() === UEBERGABE) t.textContent = BEREIT;
    const an = t.classList.contains('show');
    if (an) document.body.classList.add('ss-ka-toast');
    else setTimeout(() => { if (!t.classList.contains('show')) document.body.classList.remove('ss-ka-toast'); }, 280);
    if (!an) { gezeigt = false; leeren(); return; }
    if (gezeigt) return;
    gezeigt = true; leeren();
    if (t.textContent.trim() === BEREIT) timer.push(setTimeout(weg, 1800));
    timer.push(setTimeout(() => { y0 = scrollY; }, 1000));
  };
  // neuer Text bei gleichem Zustand → neue Meldung (Zeitgeber neu)
  new MutationObserver((ms) => { if (ms.some((m) => m.type !== 'attributes')) gezeigt = false; sync(); })
    .observe(t, { attributes: true, attributeFilter: ['class'], childList: true, characterData: true, subtree: true });
  addEventListener('scroll', () => { if (y0 !== null && Math.abs(scrollY - y0) > 150) weg(); }, { passive: true });
}

// ---------------------------------------------------------------------------
// Ankunft auf der Bühne
// ---------------------------------------------------------------------------
/** Höhe des Kopfs (gemessen, js/startseite.js --ss-kopf-ist; 57 px + Safe-Area) — dort beginnt die Bühne, solange der Kopf steht. Gemerkt
 *  bis zur nächsten Meldung „ss:kopf“ bzw. Größenänderung (die Leisten fragen im Scroll-Takt danach) */
let kopfGemerkt = 0;
function kopfHoehe() {
  if (kopfGemerkt) return kopfGemerkt;
  const v = parseFloat(getComputedStyle(document.body).getPropertyValue('--ss-kopf-ist'));
  kopfGemerkt = Number.isFinite(v) && v > 0 ? v : $('.ss-kopf')?.getBoundingClientRect().height || 57;
  return kopfGemerkt;
}
/** Lage des Rasters (= Oberkante der Bühne im Fluss) im Dokument — der Wächter von mobile.js sitzt absolut oben im Raster, klebt also nie */
const rasterOben = () => ($('.stage-sentinel', grid) || grid).getBoundingClientRect().top + scrollY;

/**
 * Sprungziele landen auf der Bühne, nicht auf der Überschrift: #gestalten (Hero, Kacheln, Menü, Suche, Gestalten-Leiste) und #konfigurator
 * (Galerie „Anpassen“, Listen, Design-Code, app.js) bekommen einen negativen scroll-margin-top, sodass die Oberkante der Bühne genau unter
 * dem Kopf steht (Inline-Stil: schlägt die Regel der Startseite). Der Banner „Mit persönlicher Gravur“ öffnet den Reiter Gravur, landet
 * ebenso auf der Bühne und setzt den Fokus ins Gravurfeld. Nach einer Übergabe (ovju:studio-design) wird die Landung einmal nachgeführt,
 * falls das weiche Scrollen bei einem Layoutwechsel ein Stück davor endete. Kein Puls mehr (ruhiges Design).
 */
function ankunft() {
  const ziele = [$('#gestalten'), sek].filter(Boolean);
  const setzen = () => {
    const r = rasterOben(), k = kopfHoehe();
    for (const el of ziele) {
      const d = r - (el.getBoundingClientRect().top + scrollY);
      if (d > 0) el.style.scrollMarginTop = `${Math.round(k - d)}px`;
    }
  };
  setzen();
  addEventListener('load', setzen);
  addEventListener('resize', setzen);
  addEventListener('ss:kopf', setzen);
  if (typeof ResizeObserver === 'function') new ResizeObserver(setzen).observe($('.ss-k-kopf', sek) || sek);
  setTimeout(setzen, 1500);

  // Ziel der Landung (Bühne unter dem Kopf) und Nachführen
  const landeY = () => Math.max(0, Math.round(rasterOben() - kopfHoehe()));
  const nachfuehren = () => {
    if (offenerDialog() || document.body.classList.contains('no-scroll')) return;
    const d = scrollY - landeY();
    if (Math.abs(d) > 14 && Math.abs(d) < 140) window.scrollTo({ top: landeY(), behavior: reduziert() ? 'instant' : 'smooth' });
  };
  addEventListener('ovju:studio-design', () => { buzz(12); setTimeout(nachfuehren, 1100); setTimeout(nachfuehren, 2100); });
  // Design-Code eingegeben (Menü, Warenkorb, Preisleiste; js/designcode.js): Steht der Konfigurator nicht im Bild — z. B. Code aus dem
  // Menü-Blatt oben am Hero —, landet die Seite auf der Bühne wie nach „Anpassen“; im Konfigurator bleibt sie, wo sie ist
  addEventListener('ovju:code-geladen', () => {
    const r = grid.getBoundingClientRect();
    if (r.bottom > kopfHoehe() + 80 && r.top < innerHeight - 80) return;
    window.scrollTo({ top: landeY(), behavior: reduziert() ? 'instant' : 'smooth' });
    setTimeout(nachfuehren, 1100);
  });

  // Banner „Mit persönlicher Gravur.“ (data-ss-gravur, js/ss-bilder.js bannerGravur): am Handy ein Ablauf — Reiter Gravur ohne eigenen
  // Sprung, Landung auf der Bühne (ohne Adresse #gestalten: Neuladen und Zurück bleiben wie vorher), danach das Feld. Erfassungsphase am
  // Dokument: ersetzt den Sprung des Links und die Reiter-Umschaltung dort, die sonst zwei weiche Scrollbewegungen gegeneinander laufen
  // ließen. Am Touchgerät KEIN Fokus nach einer Wartezeit (iOS holte damit die Tastatur mitten in den Sprung und schob die Seite selbst
  // zum Feld — unter die klebende Vorschau; startseite-daten.js fokusSelbst): nach der Landung hebt ein kurzer Ring das Feld hervor, ein
  // Tipp darauf öffnet die Tastatur. Mit Tastatur (ev.detail 0) oder Maus (schmales Fenster) wie bisher der Fokus.
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest?.('[data-ss-gravur]');
    if (!a) return;
    ev.preventDefault();
    ev.stopPropagation();
    buzz(12);
    activateTab('gravur', undefined, false, { springen: false });
    window.scrollTo({ top: landeY(), behavior: reduziert() ? 'instant' : 'smooth' });
    const feld = () => [$('#i-text'), $('#c-gravur')].find((x) => x && x.offsetParent && !x.disabled);
    if (!fokusSelbst(ev.detail === 0)) { nachDemScrollen(() => hervorheben(feld())); return; }
    const fokus = () => feld()?.focus({ preventScroll: true });
    if (reduziert()) fokus(); else setTimeout(fokus, 650);
  }, true);
}

// ---------------------------------------------------------------------------
// Leisten unten: Preisleiste (mobile.js) und Gestalten-Leiste
// ---------------------------------------------------------------------------
/**
 * Preisleiste #mobile-bar (mobile.js zeigt sie, solange die Bühne im Bild ist: .show, body.has-mbar) fährt unterhalb des Konfigurators aus
 * (body.m-konf-out: Unterkante des Rasters über 55 % der Fensterhöhe — vom Panel ist dann kein Bedienelement mehr zu sehen).
 * Gestalten-Leiste #ss-gestalten-leiste (Nachfolger der klebenden Pille der alten Handy-Seite): „Jetzt gestalten ↓/↑“ und „Vasen ab …“;
 * erscheint, sobald der Hero-Knopf aus dem Bild ist; weg, solange der Konfigurator (dort die Preisleiste), der „Jetzt gestalten“-Knopf des
 * Gravur-Banners, ein Dialog, das Menü, die Suche, das Vollbild oder der Fuß im Bild ist. Sichtbarkeit je Bild aus dem DOM (rAF-gebündelt, kein gemerkter Zustand, der veralten kann).
 * --ss-unten-h am body = Höhe der gerade sichtbaren Leiste unten (der Fuß lässt Platz), dazu scroll-padding-bottom am <html>.
 */
function leisten() {
  const bar = $('#mobile-bar'), leiste = $('#ss-gestalten-leiste'), knopf = $('#ss-gestalten-knopf'), b = document.body;
  const heroKnopf = $('#ss-hero .ss-btn-primaer'), fuss = $('#ss-fuss'), bannerKnopf = $('[data-ss-gravur]');
  let unten = 0, sichtbar = false, darunter = false, sperreBis = 0, sperre = 0, tick = false;

  const untenSetzen = () => {
    const barAn = b.classList.contains('has-mbar') && !b.classList.contains('m-konf-out') && !!bar;
    const h = barAn ? bar.offsetHeight : sichtbar && leiste ? leiste.offsetHeight : 0;
    if (h === unten) return;
    unten = h;
    b.style.setProperty('--ss-unten-h', `${h}px`);
    document.documentElement.style.scrollPaddingBottom = h ? `${h + 8}px` : '';
  };

  const pruefen = () => {
    tick = false;
    const H = innerHeight;
    // Preisleiste unterhalb des Konfigurators aus
    b.classList.toggle('m-konf-out', grid.getBoundingClientRect().bottom < H * 0.55);
    if (leiste) {
      const s = stage.getBoundingClientRect();
      const neuDarunter = s.bottom < H * 0.4 ? true : s.top > H * 0.5 ? false : darunter;
      if (neuDarunter !== darunter) { darunter = neuDarunter; leiste.classList.toggle('ss-ka-darunter', darunter); if (knopf) knopf.dataset.richtung = darunter ? 'hoch' : 'runter'; }
      const heroWeg = !heroKnopf || !heroKnopf.getClientRects().length || heroKnopf.getBoundingClientRect().bottom <= kopfHoehe();
      const k = sek.getBoundingClientRect();
      const konfNah = k.top < H - 40 && k.bottom > H * 0.4;
      const barAn = b.classList.contains('has-mbar') && !b.classList.contains('m-konf-out');
      const fussDa = !!fuss && fuss.getBoundingClientRect().top < H;
      const anders = offenerDialog() || ['ss-menue-offen', 'ss-suche-offen', 'no-scroll'].some((c) => b.classList.contains(c));
      // „Jetzt gestalten“ des Banners im Bild: nicht zweimal dieselbe Aufforderung untereinander (wie beim Hero-Knopf)
      const bk = bannerKnopf?.getClientRects().length ? bannerKnopf.getBoundingClientRect() : null;
      const bannerDa = !!bk && bk.top < H && bk.bottom > kopfHoehe();
      const zeigen = heroWeg && !konfNah && !barAn && !fussDa && !anders && !bannerDa;
      if (zeigen !== sichtbar) {
        // fährt die Preisleiste gerade aus (0,3 s), erst danach einblenden — nie zwei Leisten übereinander
        if (zeigen && Date.now() < sperreBis) { clearTimeout(sperre); sperre = setTimeout(fragen, sperreBis - Date.now() + 10); }
        else {
          sichtbar = zeigen;
          leiste.classList.toggle('ss-ka-an', zeigen);
          leiste.inert = !zeigen;
          leiste.setAttribute('aria-hidden', String(!zeigen));
        }
      }
    }
    untenSetzen();
  };
  const fragen = () => { if (!tick) { tick = true; requestAnimationFrame(pruefen); } };
  addEventListener('scroll', fragen, { passive: true });
  addEventListener('resize', fragen, { passive: true });
  // Klassen am body (has-mbar, m-konf-out, ss-menue-offen, ss-suche-offen, no-scroll): Preisleiste geht → Toast weg, Gestalten-Leiste erst
  // nach der Ausfahrt der Preisleiste
  let warBar = false;
  new MutationObserver(() => {
    const barAn = b.classList.contains('has-mbar') && !b.classList.contains('m-konf-out');
    if (warBar && !barAn) { sperreBis = Date.now() + 340; $('#toast')?.classList.remove('show'); }
    warBar = barAn;
    fragen();
  }).observe(b, { attributes: true, attributeFilter: ['class'] });
  // Dialoge öffnen und schließen (open-Attribut) — showModal ändert keine Klasse am body
  for (const d of $$('dialog')) new MutationObserver(fragen).observe(d, { attributes: true, attributeFilter: ['open'] });
  if (bar && typeof ResizeObserver === 'function') new ResizeObserver(untenSetzen).observe(bar);
  if (leiste) {
    leiste.hidden = false;   // Sichtbarkeit über .ss-ka-an (Ein- und Ausfahren), bis dahin inert
    leiste.inert = true;
    preisSpiegeln();
    knopf?.addEventListener('click', () => {
      buzz(12);
      ($('#gestalten') || sek).scrollIntoView({ behavior: reduziert() ? 'instant' : 'smooth' });
    });
  }
  fragen();
}

/** „Vasen ab 24,90 € zzgl. Versand“ der Gestalten-Leiste = Preiszeile des Hero (js/ss-bilder.js heroPreis, pricing.js abPreis) */
function preisSpiegeln() {
  const quelle = $('#ss-hero-preis'), ziel = $('#ss-gestalten-preis');
  if (!quelle || !ziel) return;
  const spiegeln = () => {
    const html = quelle.hidden ? '' : quelle.innerHTML.trim();
    if (ziel.innerHTML !== html) ziel.innerHTML = html;
    ziel.hidden = !html;
  };
  new MutationObserver(spiegeln).observe(quelle, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
  spiegeln();
}

/** Szenenbilder (#foto-modal) haben nur unten „Fertig“ — am Handy bekommt das Blatt wie alle anderen einen Kopf mit Titel und Schließen
 *  (44 × 44, löst „Fertig“ aus: dieselbe Aufräumarbeit in app.js) */
function fotoKopf() {
  const d = $('#foto-modal'), titel = $('#foto-title'), fertig = $('#foto-close');
  if (!d || !titel || $('.cart-head', d)) return;
  const kopf = document.createElement('div');
  kopf.className = 'cart-head ss-ka-kopf';
  titel.before(kopf);
  kopf.appendChild(titel);
  const zu = document.createElement('button');
  zu.type = 'button'; zu.className = 'btn btn-ghost'; zu.id = 'foto-x-close'; zu.setAttribute('aria-label', 'Schließen'); zu.textContent = '✕';
  zu.addEventListener('click', () => (fertig ? fertig.click() : d.close()));
  kopf.appendChild(zu);
}
