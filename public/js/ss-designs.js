// formsam — Desktop-Startseite: „Beliebte Designs“ (Karussell), Sets, Entdecken-Menü, Suche — Team designs.
// Lädt auf allen Breiten (js/startseite.js importiert es und ruft einmal init(kontext) auf; Fehler hier halten die anderen Teile nicht auf).
// Am Handy: Karussell als Wischreihe ohne Pfeile (css/startseite-designs.css, Block am Dateiende) — die Tastatur blättert weiter über die Spur.
// kontext = { daten: Promise der öffentlichen Startseiten-Daten (GET /api/startseite), preise: Promise von /api/pricing }.
//
// Beliebte Designs (#ss-designs, Platz „Meistgeliebte Designs“ des Entwurfs): bis zu 8 freigegebene Galerie-Entwürfe in der Reihenfolge der
//   Galerie (/api/galerie?sort=beliebt: hervorgehoben → Herzen → Bestellungen); ein Entwurf in einer Farbe auf Anfrage weicht der bestellbaren
//   Variante derselben Form (galerie-regel.js kartenAuswahl), sonst rückt er ans Ende. Bild: Render des kuratierten Entwurfs (Team bilder,
//   data-ss-szene="karte"), sonst das Bild des Eintrags (KI-Bilder mit Kennzeichnung). Badge nur, wenn es stimmt (BADGE-Regeln unten) oder
//   der Inhaber es gesetzt hat (label). Keine Sterne — es gibt keine Bewertungen je Entwurf. Herz, Detail-Dialog und Warenkorb laufen über
//   js/galerie.js (gleiche Regeln wie die Galerie). Preis = genauer Preis der Konfiguration (pricing.js), bei Aktion mit Bezugspreis
//   (durchgestrichen und darunter sichtbar „Niedrigster Preis der letzten 30 Tage: …“).
// Sets (#sets): /api/startseite → sets (Admin → Startseite → Sets; ohne Pflege Startbestand). Preis = Summe der Positionen über pricing.js
//   linePrice — Mengenrabatt nur je gleichem Design (wie im Warenkorb); mit Preisregel des Sets (set.preis: Set-Rabatt in % oder fester
//   Setpreis) der Setpreis über pricing.js setPreisVon — dieselbe Rechnung wie Warenkorb und Kasse (auch während einer Aktion). Angezeigt
//   als „Setpreis 79,00 €“ mit „einzeln zusammen 89,70 €“ und „Du sparst 10,70 €“ (Vergleich mit den heutigen Einzelpreisen — kein
//   Streichpreis, keine Prozentangabe). „Set in den Warenkorb“ legt alle Positionen auf einmal ab (mit galerieId wie die Galerie); der
//   Warenkorb erkennt das Set daran. Ohne Sets bleibt der Abschnitt aus. Bild: Foto, wenn das Set genau aus den Vasen eines Fotos besteht
//   (ss-bilder.js SET_FOTOS: Trio Column/Freiform/Orbit, Duo Fjordwelle/Drop), sonst Szene aus Renders bzw. die Bilder der Entwürfe.
// Entdecken-Menü: „Mit formsam Geld verdienen“ nur bei laufendem Programm. Suche: js/ss-suche.js.
// Alle Texte aus Konten und Admin nur über esc().
import { $, $$, esc, nachDemScrollen } from './startseite-daten.js';
import * as bilder from './ss-bilder.js';
import { fmt, unitParts, referenzpreis, referenzText, versandHTML, linePrice, setPreisVon, getColors, colorByRef, onAktionEnde } from './pricing.js';
import { addToCart, getCart, openCart, MAX_POSITIONEN } from './cart.js';
import { getAuthHeaders } from './auth.js';
import { galerieAnmelden, galerieHerz, galerieDetail, galerieZeile, galeriePosten } from './galerie.js';
import { kartenAuswahl } from './galerie-regel.js';
import { openAnfrage } from './anfrage.js';
import { showToast, bumpCart } from './mobile.js';
import { PRODUCTS, PATTERNS } from './geometry.js';
import { initSuche } from './ss-suche.js';

/** Badge-Regeln (nur wahr): Label des Inhabers > „Bestseller“ > „Neu“ > „Empfohlen“ (vom Inhaber hervorgehoben, wie in der Galerie) */
export const BADGE = Object.freeze({
  bestsellerMin: 5,   // „Bestseller“: mindestens so oft bestellt (bezahlt, nicht storniert, ohne Bestellungen des Erstellers — Zählung der Galerie) …
  bestsellerRang: 3,  // … und unter den 3 meistbestellten aller freigegebenen Entwürfe (nur, wenn die ganze Galerie geladen ist)
  neuTage: 30,        // „Neu“: Entwurf aus der Community, vor höchstens 30 Tagen freigegeben (der Startbestand des Shops ist nicht „neu“)
});
const KARTEN = 8, SEITE = 24, MAX_LADEN = 96;
const reduziert = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Leerzeichen um „· 2 Vasen“ in der Set-Zeile: am Handy geschützt — „passen. · 2 Vasen“ bricht nur als Ganzes um, kein „·“ am Zeilenrand und
 *  kein „2 | Vasen“; ab 701 px unverändert (Desktop pixelgleich). Die Fassung wird beim Laden gewählt (über 701 px hinweg lädt die Seite neu) */
const setLuecke = () => (matchMedia('(max-width: 700px)').matches ? '\u00a0' : ' ');

let kontext = null;
let galerie = { alle: [], vollstaendig: false };
let sets = [];

// ---------------------------------------------------------------------------
// Daten
// ---------------------------------------------------------------------------
async function ladeGalerie() {
  const alle = [];
  let von = 0, gesamt = 0;
  while (von < MAX_LADEN) {
    const r = await fetch(`/api/galerie?sort=beliebt&von=${von}&anzahl=${SEITE}`, { headers: { accept: 'application/json', ...getAuthHeaders() } })
      .then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (!r?.ok || !Array.isArray(r.eintraege)) break;
    alle.push(...r.eintraege);
    gesamt = Number(r.gesamt) || alle.length;
    if (!r.mehr) break;
    von += SEITE;
  }
  galerie = { alle, vollstaendig: alle.length >= gesamt };
  galerieAnmelden(alle);
  return galerie;
}
/** Farben sind da (app.js setzt sie nach /api/colors) — höchstens ~10 s warten, dann ohne */
function farbenDa() {
  return new Promise((ok) => {
    let n = 0;
    const warte = () => { if (getColors().length || ++n > 40) ok(); else setTimeout(warte, 250); };
    warte();
  });
}

/** Badge eines Entwurfs (null = keins) — Regeln BADGE oben */
export function badgeFuer(e, { alle = [], vollstaendig = false, jetzt = Date.now() } = {}) {
  if (typeof e?.label === 'string' && e.label.trim()) return e.label.trim();
  if (vollstaendig && (e.bestellt | 0) >= BADGE.bestsellerMin) {
    const rang = [...alle].filter((x) => (x.bestellt | 0) >= BADGE.bestsellerMin).sort((a, b) => (b.bestellt | 0) - (a.bestellt | 0)).slice(0, BADGE.bestsellerRang);
    if (rang.some((x) => x.id === e.id)) return 'Bestseller';
  }
  const frei = Date.parse(e?.freigegebenAt || '');
  if (!e?.kuratiert && Number.isFinite(frei) && jetzt - frei >= 0 && jetzt - frei <= BADGE.neuTage * 864e5) return 'Neu';
  if (e?.hervorgehoben) return 'Empfohlen';
  return null;
}

// ---------------------------------------------------------------------------
// Bausteine
// ---------------------------------------------------------------------------
const cm = (mm) => `${String(Math.round(mm) / 10).replace('.', ',')} cm`;
function merkmale(e) {
  const c = e.config || {};
  const form = c.preset === 'eigene' ? 'Eigene Form' : PRODUCTS[c.product || 'vase']?.presets?.[c.preset]?.label || '';
  return [form, PATTERNS[c.pattern] || '', c.height ? cm(c.height) : ''].filter(Boolean).join(' · ');
}
const farbeVon = (e) => colorByRef(e?.config?.color, null);
/** Name des Bildes eines kuratierten Entwurfs (Render von Team bilder) oder null */
const renderName = (e) => { try { return typeof bilder.bildFuerKonfig === 'function' ? bilder.bildFuerKonfig(e?.config) : null; } catch { return null; } };
const herzSvg = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 20s-7.2-4.4-8.6-9.1C2.5 7.6 4.6 4.8 7.6 4.8c1.9 0 3.4 1 4.4 2.6 1-1.6 2.5-2.6 4.4-2.6 3 0 5.1 2.8 4.2 6.1C19.2 15.6 12 20 12 20z" fill="var(--ss-d-herz, none)" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
const pfeilSvg = '<svg class="ss-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12h14m-5-5 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function herzKnopf(e) {
  const n = Math.max(0, e.likes | 0);
  // Zahl nur, wenn es Herzen gibt (sichtbar wie vorgelesen — keine „0“)
  const label = `${e.geliked ? 'Herz zurücknehmen' : 'Herz geben'}: „${e.titel}“${n ? ` (${n} ${n === 1 ? 'Herz' : 'Herzen'})` : ''}`;
  return `<button type="button" class="ss-d-herz${e.geliked ? ' an' : ''}" data-ss-d-herz="${esc(e.id)}" aria-pressed="${e.geliked ? 'true' : 'false'}" aria-label="${esc(label)}"${e.eigener ? ' title="Dein eigener Entwurf"' : ''}>${herzSvg}${n ? `<span aria-hidden="true">${n}</span>` : ''}</button>`;
}
/** Bild einer Karte: Render (Szene „karte“, Team bilder) oder Bild des Eintrags (KI gekennzeichnet) oder ruhiger Platzhalter */
function kartenBild(e) {
  const r = renderName(e);
  // Höhe der Vase maßstäblich zur echten Höhe (20 cm ≙ 64 % der Szene) — eine 13-cm-Kugel steht kleiner da als eine 18-cm-Flasche
  const h = Math.round(64 * Math.min(220, Math.max(80, Number(e.config?.height) || 180)) / 200);
  if (r) return `<div class="ss-szene ss-szene-studio ss-d-szene" data-ss-szene="karte" data-ss-design="${esc(r.replace(/^design-/, ''))}" style="--ss-d-h:${h}%" aria-hidden="true"></div>`;
  if (e.bild) return `<img src="${esc(e.bild)}" alt="" width="290" height="330" loading="lazy" decoding="async" data-ss-d-img>${e.ki ? '<mark class="ki-tag ss-d-ki">KI-Inszenierung</mark>' : ''}`;
  return platzhalter(e);
}
function platzhalter(e) {
  const hex = /^#[0-9a-f]{6}$/i.test(farbeVon(e)?.hex || '') ? farbeVon(e).hex : '#d9cfbf';
  return `<span class="ss-d-platzhalter" style="--ss-d-farbe:${hex}" aria-hidden="true"><svg viewBox="0 0 78.99 100" focusable="false"><use href="#fs-l5"/><use href="#fs-l4"/><use href="#fs-l3"/><use href="#fs-l2"/><use href="#fs-l1"/></svg></span>`;
}
/** Preis einer Karte: genauer Stückpreis der Konfiguration; bei Aktion mit niedrigstem Preis der letzten 30 Tage (§ 11 PAngV) — sichtbar als
 *  eigene Zeile unter dem Preis (wie #price-ref im Konfigurator und .ref-zeile in der Galerie; ein title allein sieht am Handy niemand).
 *  Der durchgestrichene Betrag ist für Screenreader aus: die Zeile nennt ihn schon, sonst käme er zweimal */
function preisHTML(e) {
  const it = galeriePosten(e);
  const q = unitParts(it);
  if (!(q.unit > 0)) return '';
  const ref = referenzpreis(it), ship = versandHTML({ kurz: true });
  const zzgl = ship ? ` <small class="ss-d-versand">${ship}</small>` : '';
  if (!ref) return `<span class="ss-preis">${fmt(q.unit)}</span>${zzgl}`;
  const t = esc(referenzText(ref.tiefst));
  return `<span class="ss-preis ss-d-aktion">${fmt(q.unit)}</span> <s class="ss-d-streich" title="${t}" aria-hidden="true">${fmt(ref.tiefst)}</s>${zzgl}<small class="ss-d-ref">${t}</small>`;
}
/** Farbe des Entwurfs (wahr: genau diese Farbe) und wie viele weitere bestellbare Farben es im Konfigurator gibt */
function farbenHTML(e) {
  const c = farbeVon(e);
  if (!c) return '';
  const weitere = getColors().filter((x) => x && x.id !== c.id && x.active !== false && x.aufAnfrage !== true).length;
  const hex = /^#[0-9a-f]{6}$/i.test(c.hex || '') ? c.hex : '#d9cfbf';
  return `<p class="ss-d-farben"><span class="ss-d-punkt" style="--ss-d-farbe:${hex}" aria-hidden="true"></span>${esc(c.name)}${c.aufAnfrage ? ' <span class="ss-d-anfrage">(auf Anfrage)</span>' : ''}`
    + `${weitere ? ` <span class="ss-d-weitere" title="In ${weitere} weiteren Farben gestaltbar (Anpassen im Konfigurator)">+${weitere}<span class="ss-unsichtbar"> weitere Farben im Konfigurator</span></span>` : ''}</p>`;
}
function karteHTML(e, i, n, badge) {
  const meta = [e.von ? `von ${e.von}` : 'formsam-Entwurf', e.bestellt > 0 ? `${e.bestellt}-mal bestellt` : ''].filter(Boolean).join(' · ');
  // Bild aus dem Eintrag mit KI-Kennzeichnung (kein Render): steht nur im Bild (aria-hidden) → auch im Namen des Titelknopfs
  const ki = !renderName(e) && e.bild && e.ki ? ', Bild: KI-Inszenierung' : '';
  return `<div class="ss-d-folie" role="group" aria-roledescription="Folie" aria-label="${i + 1} von ${n}">
    <article class="ss-d-karte" data-ss-d="${esc(e.id)}">
      <div class="ss-d-bild">
        <button type="button" class="ss-d-bild-knopf" data-ss-d-open="${esc(e.id)}" tabindex="-1" aria-hidden="true">${kartenBild(e)}</button>
        ${badge ? `<span class="ss-d-badge">${esc(badge)}</span>` : ''}
        ${herzKnopf(e)}
      </div>
      <h3 class="ss-d-name"><button type="button" data-ss-d-open="${esc(e.id)}" aria-label="${esc(`„${e.titel}“ ansehen: ${merkmale(e)}${ki}`)}">${esc(e.titel)}</button></h3>
      <p class="ss-d-meta">${esc(meta)}</p>
      <p class="ss-d-preis">${preisHTML(e)}</p>
      ${farbenHTML(e)}
    </article>
  </div>`;
}

// ---------------------------------------------------------------------------
// Beliebte Designs: Karussell
// ---------------------------------------------------------------------------
function designsRender() {
  const sek = $('#ss-designs'), box = $('#ss-designs-inhalt');
  if (!sek || !box) return;
  // bis zu 8 Karten, Farben auf Anfrage nicht vorn: an ihrer Stelle die bestellbare Variante derselben Form (galerie-regel.js kartenAuswahl)
  const karten = kartenAuswahl(galerie.alle, KARTEN, (e) => !!galerieZeile(e).zeile);
  sek.hidden = !karten.length;
  if (!karten.length) { box.innerHTML = ''; return; }
  const spurAlt = $('#ss-d-spur');
  const pos = spurAlt ? spurAlt.scrollLeft : 0;
  box.innerHTML = `<div class="ss-d-spur" id="ss-d-spur" role="region" aria-roledescription="Karussell" aria-label="Beliebte Designs – mit ← und → blättern" tabindex="0"><div class="ss-d-reihe">${karten.map((e, i) => karteHTML(e, i, karten.length, badgeFuer(e, galerie))).join('')}</div></div>`;
  const spur = $('#ss-d-spur');
  spur.scrollLeft = pos;
  for (const img of $$('img[data-ss-d-img]', spur)) {
    img.addEventListener('error', () => { const e = galerie.alle.find((x) => x.id === img.closest('[data-ss-d]')?.dataset.ssD); img.nextElementSibling?.matches('.ss-d-ki') && img.nextElementSibling.remove(); img.outerHTML = platzhalter(e || {}); }, { once: true });
  }
  try { bilder.fuelleSzenen?.(spur); } catch { /* Szenen bleiben CSS */ }
  spur.addEventListener('scroll', pfeileStand, { passive: true });
  $('#ss-d-pfeile').hidden = false;
  pfeileStand();
}
function schritt(spur) {
  const k = spur.querySelector('.ss-d-folie');
  if (!k) return spur.clientWidth;
  const gap = parseFloat(getComputedStyle(k.parentElement).columnGap) || 20;
  const w = k.getBoundingClientRect().width + gap;
  return Math.max(1, Math.floor((spur.clientWidth + gap) / w)) * w;
}
function pfeileStand() {
  const spur = $('#ss-d-spur');
  if (!spur) return;
  const zurueck = $('#ss-d-zurueck'), weiter = $('#ss-d-weiter');
  const amAnfang = spur.scrollLeft <= 2, amEnde = spur.scrollLeft + spur.clientWidth >= spur.scrollWidth - 2;
  zurueck.disabled = amAnfang; weiter.disabled = amEnde;
  $('#ss-d-pfeile').classList.toggle('ss-d-alle-sichtbar', amAnfang && amEnde);
}
function karussell() {
  $('#ss-d-zurueck')?.addEventListener('click', () => { const s = $('#ss-d-spur'); s?.scrollBy({ left: -schritt(s), behavior: reduziert() ? 'auto' : 'smooth' }); });
  $('#ss-d-weiter')?.addEventListener('click', () => { const s = $('#ss-d-spur'); s?.scrollBy({ left: schritt(s), behavior: reduziert() ? 'auto' : 'smooth' }); });
  // Tastatur: ←/→ springt im Karussell von Karte zu Karte (Fokus auf den Namen), Pos1/Ende an den Anfang/das Ende
  $('#ss-designs-inhalt')?.addEventListener('keydown', (ev) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(ev.key)) return;
    const folien = $$('.ss-d-folie', ev.currentTarget);
    const i = folien.findIndex((f) => f.contains(document.activeElement));
    if (i < 0) {
      // Fokus auf der Spur selbst: ←/→ scrollt der Browser; Pos1/Ende scrollten sonst die ganze Seite → an Anfang/Ende des Karussells
      const spur = $('#ss-d-spur');
      if (!spur || document.activeElement !== spur || (ev.key !== 'Home' && ev.key !== 'End')) return;
      ev.preventDefault();
      spur.scrollTo({ left: ev.key === 'Home' ? 0 : spur.scrollWidth, behavior: reduziert() ? 'auto' : 'smooth' });
      return;
    }
    const j = ev.key === 'Home' ? 0 : ev.key === 'End' ? folien.length - 1 : Math.max(0, Math.min(folien.length - 1, i + (ev.key === 'ArrowRight' ? 1 : -1)));
    ev.preventDefault();
    const ziel = folien[j].querySelector('.ss-d-name button');
    ziel?.focus({ preventScroll: true });
    folien[j].scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: reduziert() ? 'auto' : 'smooth' });
  });
  window.addEventListener('resize', pfeileStand, { passive: true });
}

// ---------------------------------------------------------------------------
// Sets
// ---------------------------------------------------------------------------
/**
 * Preise eines Sets wie im Warenkorb: Zeilen wie „Set in den Warenkorb“ — gleiche Entwürfe zusammen (Mengenrabatt nur je gleichem Design),
 * Setpreis nach der Preisregel des Sets (pricing.js setPreisVon) → { einzeln, setpreis, ersparnis } | null (Preis nicht berechenbar)
 */
export function setPreis(set) {
  const gruppen = new Map();
  for (const e of set.eintraege || []) { const g = gruppen.get(e.id); if (g) g.qty++; else gruppen.set(e.id, { e, qty: 1 }); }
  const zeilen = [];
  for (const { e, qty } of gruppen.values()) {
    const it = { ...galeriePosten(e), qty };
    const l = linePrice(it);
    if (!(l.line > 0)) return null;
    zeilen.push({ gid: e.id, qty, line: l.line });
  }
  return setPreisVon(set, zeilen);
}
const VORTEILE = [
  ['Ein Klick, alle Vasen', 'Das ganze Set auf einmal in den Warenkorb.'],
  ['Jede einzeln anpassbar', 'Form, Oberfläche und Farbe im Konfigurator.'],
  ['Einzeln für dich gedruckt', 'Auf Bestellung, Schicht für Schicht.'],
];
const VORTEIL_SVG = [
  '<path d="M3 4.5h2.3l2.2 10.2a1 1 0 0 0 1 .8h8.6a1 1 0 0 0 1-.8L20 8H6"/><circle cx="9.6" cy="19.3" r="1.2"/><circle cx="16.6" cy="19.3" r="1.2"/>',
  '<path d="M15.2 4.8 19.2 8.8 8.6 19.4l-4.8.8.8-4.8z"/><path d="m13.4 6.6 4 4"/>',
  '<path d="M7 4h10M6 8h12M5 12h14M6 16h12M8 20h8"/>',
];
/**
 * Bild eines Sets: Foto, wenn das Set genau aus dessen Vasen besteht (ss-bilder.js setFotoFuer; mit KI-Kennzeichnung und dem Hinweis, dass
 * Oberfläche und Details abweichen können — die Column im Trio-Foto hat wellige Rippen — und die Deko nicht dazugehört), sonst die Szene mit den Renders (Team bilder, nur wenn ALLE Entwürfe kuratiert und unverändert sind), sonst
 * die Bilder der Entwürfe
 */
function setBild(set, { mini = false } = {}) {
  let foto = null;
  try { foto = bilder.setFotoFuer?.(set.eintraege) || null; } catch { foto = null; }
  if (foto) {
    const f = `${bilder.BILD_ORDNER}${foto.name}`;
    if (mini) return `<span class="ss-d-mini ss-d-mini-foto" aria-hidden="true"><img src="${esc(f)}-mini.webp" alt="" width="96" height="96" loading="lazy" decoding="async" data-ss-d-img></span>`;
    return `<figure class="ss-d-sets-foto"><div class="ss-d-sets-foto-bild"><img src="${esc(f)}-900.webp" srcset="${[600, 900, 1216].map((w) => `${esc(f)}-${w}.webp ${w}w`).join(', ')}" `
      + `sizes="(max-width: 1023px) min(560px, 100vw), min(608px, 50vw)" width="1216" height="1216" alt="${esc(foto.alt)}" loading="lazy" decoding="async">`
      + '<mark class="ki-tag ss-d-ki" aria-hidden="true">KI-Inszenierung</mark></div>'
      + '<figcaption class="ss-d-sets-foto-text">Oberfläche und Details können abweichen, maßgeblich ist die 3D-Vorschau. Pflanzen und Deko gehören nicht zum Set.</figcaption></figure>';
  }
  const namen = (set.eintraege || []).map(renderName);
  const titel = (set.eintraege || []).map((e) => e.titel).join(', ');
  if (namen.length >= 2 && namen.every(Boolean)) {
    if (mini) return `<span class="ss-d-mini ss-d-mini-render" aria-hidden="true">${namen.slice(0, 4).map((n) => `<img src="/img/startseite/${esc(n)}-1x.webp" alt="" loading="lazy" decoding="async">`).join('')}</span>`;
    return `<div class="ss-szene ss-d-sets-szene" data-ss-szene="sets" data-ss-set="${esc(set.id)}" role="img" aria-label="${esc(`Set „${set.name}“: ${titel}`)}"></div>`;
  }
  const teile = (set.eintraege || []).slice(0, 4);
  const ki = teile.some((e) => e.ki && e.bild);
  const zellen = teile.map((e) => (e.bild ? `<img src="${esc(e.bild)}" alt="" loading="lazy" decoding="async" data-ss-d-img>` : platzhalter(e))).join('');
  if (mini) return `<span class="ss-d-mini ss-d-mini-${teile.length}" aria-hidden="true">${zellen}</span>`;
  return `<div class="ss-d-collage ss-d-collage-${teile.length}" role="img" aria-label="${esc(`Set „${set.name}“: ${titel}`)}">${zellen}${ki ? '<mark class="ki-tag ss-d-ki">KI-Inszenierung</mark>' : ''}</div>`;
}
function setTeilHTML(e) {
  const it = galeriePosten(e), q = unitParts(it), c = farbeVon(e);
  return `<li class="ss-d-teil">
    <span class="ss-d-teil-bild">${e.bild ? `<img src="${esc(e.bild)}" alt="" width="56" height="56" loading="lazy" decoding="async" data-ss-d-img>` : platzhalter(e)}</span>
    <span class="ss-d-teil-text"><button type="button" class="ss-d-teil-name" data-ss-d-open="${esc(e.id)}">${esc(e.titel)}</button><small>${esc([merkmale(e), c?.name || ''].filter(Boolean).join(' · '))}</small></span>
    <span class="ss-preis ss-d-teil-preis">${q.unit > 0 ? fmt(q.unit) : ''}</span>
  </li>`;
}
function setKnopf(set) {
  const z = (set.eintraege || []).map(galerieZeile);
  if (z.some((x) => x.fehler)) return '<button type="button" class="ss-btn ss-btn-primaer" disabled>Gerade nicht bestellbar</button>';
  if (z.some((x) => x.anfrage)) return `<button type="button" class="ss-btn ss-btn-primaer" data-ss-d-set-korb="${esc(set.id)}">Farbe anfragen</button>`;
  return `<button type="button" class="ss-btn ss-btn-primaer" data-ss-d-set-korb="${esc(set.id)}">Set in den Warenkorb</button>`;
}
/** Preis in der Set-Zeile: Setpreis (mit Ersparnis darunter „einzeln zusammen …“) bzw. die Summe der Vasen */
function setZeilenPreisHTML(preis) {
  if (!preis) return '';
  if (!(preis.ersparnis > 0)) return `<span class="ss-preis">${fmt(preis.einzeln)}</span>`;
  return `<span class="ss-unsichtbar">Setpreis </span><span class="ss-preis">${fmt(preis.setpreis)}</span><small class="ss-d-set-einzeln">einzeln zusammen ${fmt(preis.einzeln)}</small>`;
}
/** Summe im aufgeklappten Set: „Setpreis 79,00 €“ + „Einzeln zusammen 89,70 € · Du sparst 10,70 €“ bzw. „Zusammen 89,70 €“ */
function setSummeHTML(preis, ship) {
  const zzgl = ship ? ` <small>${ship}</small>` : '';
  if (!preis) return `<p class="ss-d-summe"><span>Zusammen</span>${zzgl}</p>`;
  if (!(preis.ersparnis > 0)) return `<p class="ss-d-summe"><span>Zusammen</span> <span class="ss-preis">${fmt(preis.einzeln)}</span>${zzgl}</p>`;
  return `<div class="ss-d-summe-box"><p class="ss-d-summe"><span>Setpreis</span> <span class="ss-preis">${fmt(preis.setpreis)}</span>${zzgl}</p>`
    + `<p class="ss-d-set-spar">Einzeln zusammen ${fmt(preis.einzeln)} · <b>Du sparst ${fmt(preis.ersparnis)}</b></p></div>`;
}
/** Set so nicht bestellbar: 'anfrage' (eine Farbe nur auf Anfrage) | 'fehler' (ein Entwurf gesperrt) | '' — dann kein Betrag, wie /vasen und /sets/<slug> */
function setZustand(set) {
  const z = (set.eintraege || []).map(galerieZeile);
  return z.some((x) => x.fehler) ? 'fehler' : z.some((x) => x.anfrage) ? 'anfrage' : '';
}
function setZeileHTML(set, offen) {
  const zustand = setZustand(set), preis = zustand ? null : setPreis(set), n = set.eintraege.length, id = esc(set.id);
  const ship = versandHTML({ kurz: true }), mitSetpreis = preis?.ersparnis > 0;
  return `<li class="ss-d-set${offen ? ' offen' : ''}" data-ss-d-set="${id}">
    <div class="ss-d-set-zeile">
      ${setBild(set, { mini: true })}
      <div class="ss-d-set-info">
        ${set.label ? `<p class="ss-d-set-label">${esc(set.label)}</p>` : ''}
        <h3 class="ss-d-set-name">${esc(set.name)}</h3>
        <p class="ss-d-set-text">${esc([set.beschreibung, `${n}${setLuecke()}Vasen`].filter(Boolean).join(`${setLuecke()}·${setLuecke()}`))}</p>
      </div>
      <p class="ss-d-set-preis">${zustand === 'anfrage' ? 'Preis auf Anfrage' : setZeilenPreisHTML(preis)}</p>
      <button type="button" class="ss-d-set-auf ss-link" aria-expanded="${offen ? 'true' : 'false'}" aria-controls="ss-d-set-${id}">Set ansehen<svg class="ss-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m7 10 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    </div>
    <div class="ss-d-set-detail" id="ss-d-set-${id}"${offen ? '' : ' hidden'}>
      <ul class="ss-d-teile">${set.eintraege.map(setTeilHTML).join('')}</ul>
      <div class="ss-d-set-fuss">
        ${zustand === 'anfrage' ? '<p class="ss-d-summe"><span>Preis auf Anfrage</span></p>' : zustand ? '' : setSummeHTML(preis, ship)}
        ${setKnopf(set)}
      </div>
      <p class="ss-klein ss-d-set-hinweis">Jede Vase ist ein eigener Entwurf aus der Galerie.${mitSetpreis ? ' Den Setpreis rechnet der Warenkorb, solange alle Vasen des Sets unverändert darin liegen.' : ''} Mengenrabatt gilt je gleichem Design.</p>
    </div>
  </li>`;
}
let setOffen = null;   // ID des aufgeklappten Sets (Szene links zeigt es); null = keins aufgeklappt, Szene zeigt das erste
let setsGesprungen = false;
/** „Set im Shop ansehen“ der Set-Seite (/sets/<slug> → /?set=<id>#sets): dieses Set aufgeklappt zeigen — einmal, danach ohne ?set */
let setAusAdresse = (() => { try { return new URL(location.href).searchParams.get('set'); } catch { return null; } })();
function setsRender() {
  const sek = $('#sets'), box = $('#ss-sets-inhalt');
  if (!sek || !box) return;
  sek.hidden = !sets.length;
  // „Sets“ in Kopf und Fuß nur, wenn es den Abschnitt gibt (sonst führte #sets ins Leere) — wie Kachel und Suche
  for (const el of $$('[data-ss-sets-link]')) el.hidden = !sets.length;
  if (setAusAdresse !== null) {
    if (sets.some((s) => s.id === setAusAdresse)) setOffen = setAusAdresse;
    setAusAdresse = null;
    try { const u = new URL(location.href); u.searchParams.delete('set'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch { /* Adresse bleibt */ }
  }
  if (!sets.length) { box.innerHTML = ''; return; }
  const zeige = sets.find((s) => s.id === setOffen) || sets[0];
  box.innerHTML = `<div class="ss-zwei ss-d-sets${sets.some((s) => s.id === setOffen) ? ' ss-d-offen' : ''}">
    <div class="ss-d-sets-bild" id="ss-d-sets-bild">${setBild(zeige)}</div>
    <div class="ss-d-sets-text">
      <p class="ss-eyebrow">Sets</p>
      <h2 class="ss-h2" id="ss-sets-titel">Zusammen gedacht.</h2>
      <p class="ss-text ss-d-sets-sub">Zwei bis vier Vasen aus der Galerie, die du zusammen bestellst – mit einem Klick.</p>
      <ul class="ss-d-vorteile">${VORTEILE.map(([t, s], i) => `<li><svg class="ss-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${VORTEIL_SVG[i]}</g></svg><span><b>${t}</b>${s}</span></li>`).join('')}</ul>
      <ul class="ss-d-setliste">${sets.map((s) => setZeileHTML(s, s.id === setOffen)).join('')}</ul>
    </div>
  </div>`;
  for (const img of $$('img[data-ss-d-img]', box)) img.addEventListener('error', () => img.remove(), { once: true });
  try { bilder.fuelleSzenen?.(box); } catch { /* Szene bleibt CSS */ }
  // Ankunft über /#sets (Link „Sets“ auf /faq, /uhren, aus Mails): Der Abschnitt ist beim Laden noch verborgen, der Browser fand den Anker
  // nicht — einmal selbst hinspringen, sobald er steht (nicht, wenn die Besucherin inzwischen selbst gescrollt hat)
  if (location.hash === '#sets' && !setsGesprungen) {
    setsGesprungen = true;
    if (scrollY < 40) nachDemScrollen(() => { if (scrollY < 40 && location.hash === '#sets') sek.scrollIntoView({ block: 'start' }); });
  }
}
function setUmschalten(id) {
  setOffen = setOffen === id ? null : id;
  for (const li of $$('.ss-d-set')) {
    const an = li.dataset.ssDSet === setOffen;
    li.classList.toggle('offen', an);
    li.querySelector('.ss-d-set-auf')?.setAttribute('aria-expanded', String(an));
    const d = li.querySelector('.ss-d-set-detail');
    if (d) d.hidden = !an;
  }
  $('.ss-d-sets')?.classList.toggle('ss-d-offen', !!setOffen);
  const set = sets.find((s) => s.id === setOffen) || sets[0];
  const bild = $('#ss-d-sets-bild');
  if (bild && set) { bild.innerHTML = setBild(set); for (const img of $$('img[data-ss-d-img]', bild)) img.addEventListener('error', () => img.remove(), { once: true }); try { bilder.fuelleSzenen?.(bild); } catch { /* CSS */ } }
}
/** Alle Positionen eines Sets auf einmal in den Warenkorb (gleiche Zeilen wie aus der Galerie, mit galerieId) */
export function setInDenWarenkorb(id) {
  const set = sets.find((s) => s.id === id);
  if (!set) return false;
  const zeilen = set.eintraege.map(galerieZeile);
  const f = zeilen.find((z) => z.fehler);
  if (f) { showToast(f.fehler, 4500); return false; }
  const a = zeilen.find((z) => z.anfrage);
  if (a) { openAnfrage(a.anfrage); return false; }
  // Platz: höchstens MAX_POSITIONEN verschiedene Positionen (gleiche Designs erhöhen nur die Menge — wie cart.js addToCart)
  const vorhanden = new Set(getCart().map((it) => it.sig));
  const neu = new Set(zeilen.map((z) => JSON.stringify({ ...z.zeile.config, colorName: z.zeile.colorName })).filter((s) => !vorhanden.has(s)));
  if (getCart().length + neu.size > MAX_POSITIONEN) { showToast(`Im Warenkorb ist nicht genug Platz für das ganze Set (höchstens ${MAX_POSITIONEN} verschiedene Designs).`, 5000); return false; }
  let n = 0;
  for (const z of zeilen) if (addToCart(z.zeile, { silent: true })) n++;
  if (n) { bumpCart(); openCart(); }
  return n === zeilen.length;
}

// ---------------------------------------------------------------------------
// Herz, Detail, Sets — ein Hörer für den Abschnitt (auch für später eingefügte Karten)
// ---------------------------------------------------------------------------
function klicks() {
  document.addEventListener('click', (ev) => {
    const t = ev.target.closest?.('[data-ss-d-herz],[data-ss-d-open],[data-ss-d-set-korb],.ss-d-set-auf');
    if (!t) return;
    if (t.dataset.ssDHerz) return galerieHerz(t.dataset.ssDHerz);
    if (t.dataset.ssDOpen) { if (!galerieDetail(t.dataset.ssDOpen)) location.href = `/?entwurf=${encodeURIComponent(t.dataset.ssDOpen)}`; return; }
    if (t.dataset.ssDSetKorb) return setInDenWarenkorb(t.dataset.ssDSetKorb);
    if (t.classList.contains('ss-d-set-auf')) setUmschalten(t.closest('[data-ss-d-set]')?.dataset.ssDSet);
  });
  // Herz an anderer Stelle (Detail-Dialog, Galerie) geändert → Karte nachziehen
  window.addEventListener('ovju:galerie-herz', (ev) => {
    const { id, likes, geliked } = ev.detail || {};
    const e = galerie.alle.find((x) => x.id === id);
    if (!e) return;
    Object.assign(e, { likes, geliked });
    for (const b of $$(`[data-ss-d-herz="${CSS.escape(id)}"]`)) {
      const fokus = document.activeElement === b;
      b.outerHTML = herzKnopf(e);
      if (fokus) $(`[data-ss-d-herz="${CSS.escape(id)}"]`)?.focus();
    }
  });
  // An-/Abmeldung: Herzen und „eigener Entwurf“ neu
  const neu = () => ladeGalerie().then(designsRender).catch(() => {});
  window.addEventListener('ovju:angemeldet', neu);
  window.addEventListener('ovju:abgemeldet', neu);
}

// ---------------------------------------------------------------------------
// Entdecken-Menü: „Mit formsam Geld verdienen“ nur bei laufendem Programm (gleiche Angabe wie der Abschnitt, /api/pricing → empfehlungSaetze)
// ---------------------------------------------------------------------------
function menue(p) {
  const li = $('#ss-d-menue-geld');
  if (li) li.hidden = !p?.empfehlungSaetze;
}

export function init(k) {
  kontext = k;
  karussell();
  klicks();
  const preise = kontext?.preise || Promise.resolve(null);
  preise.then(menue).catch(() => {});
  const daten = (kontext?.daten || Promise.resolve(null)).catch(() => null);
  // Galerie und Startseiten-Daten parallel; gezeichnet wird mit Preisen und (wenn möglich) Farben
  Promise.all([ladeGalerie().catch(() => galerie), daten, preise.catch(() => null)]).then(async ([, d]) => {
    sets = Array.isArray(d?.sets) ? d.sets.filter((s) => s && Array.isArray(s.eintraege) && s.eintraege.length >= 2) : [];
    galerieAnmelden(sets.flatMap((s) => s.eintraege));
    await farbenDa();
    designsRender();
    setsRender();
  }).catch((err) => console.error('Startseite (designs):', err));
  // Aktion beginnt/endet: Preise neu
  onAktionEnde(() => { designsRender(); setsRender(); });
  initSuche({ galerie: () => galerie.alle, daten });
}
