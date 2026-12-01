// formsam — Desktop-Startseite: Szenen und Bilder (Hero, Kacheln, Sets, Banner, Story, Karten) — Team bilder.
// Lädt auf allen Breiten (js/startseite.js importiert es und ruft einmal init(kontext) auf; Fehler hier halten die anderen Teile nicht auf).
// kontext = { daten: Promise der öffentlichen Startseiten-Daten (GET /api/startseite), preise: Promise von /api/pricing }.
//
// Szenen: jedes Element mit data-ss-szene="<name>" (Klasse .ss-szene, css/startseite-szenen.css) bekommt hier seine Vasen —
// freigestellte WebP aus den ECHTEN 3D-Modellen des Konfigurators (public/img/startseite/, Herkunft und Konfigurationen:
// docs/startseite-bilder.md), Pampasgras/Zweige als SVG, Schatten und Lichtstrahl als CSS. Ohne Füllung (kein JS, unbekannter Name)
// bleibt die reine CSS-Szene (Wand, Strahl, Tisch). Namen: hero, banner, story, kachel-gestalten, kachel-designs, kachel-sets, sets
// (aus einem Set: data-ss-set="<id>", sonst das erste), karte (data-ss-design="<studioId>"), uhren (nur Wand — es gibt noch keine Uhren).
// Auch später eingefügte Szenen (Karten, Sets der anderen Module) werden gefüllt (MutationObserver); fuelleSzenen(root) geht direkt.
// Sets/Karten zeigen nur Vasen, die genau so im Set bzw. Entwurf stecken (bildFuerKonfig) — sonst bleibt die Szene leer, statt etwas
// anderes zu zeigen. Alle Bilder lazy, nur der Hero lädt sofort (die große Vase mit fetchpriority="high").
import { $, fokusSelbst, hervorheben, nachDemScrollen } from './startseite-daten.js';
import { STUDIO_DESIGNS } from './studio-designs.js';
import { abPreis, fmt, versandHTML, onAktionEnde, getColors } from './pricing.js';

export const BILD_ORDNER = '/img/startseite/';
/** Bildbestand: Name → [Breite, Höhe] der 2×-Fassung (1× = <name>-1x.webp, halbe Größe), Höhe der Vase in mm (maßstäbliche Gruppen) */
export const BILDER = {
  'hero-voronoi': [389, 760, 180], 'hero-orbit': [391, 500, 115], 'hero-twist': [333, 680, 160],
  'banner-gravur': [335, 740, 200], 'story-flow': [370, 820, 200],
  'design-twist': [335, 660, 180], 'design-orbit': [502, 660, 130], 'design-flow': [339, 660, 180], 'design-drop': [360, 660, 170],
  'design-column': [303, 660, 170], 'design-own': [317, 660, 180], 'design-hammer': [342, 660, 170], 'design-voronoi': [337, 660, 180],
  'design-fjord': [326, 660, 200],
  'form-twist': [80, 160, 180], 'form-orbit': [120, 160, 130], 'form-flow': [80, 160, 180], 'form-drop': [86, 160, 170],
  'form-column': [72, 160, 170], 'form-own': [76, 160, 180],
};
/**
 * Öffnung je Vasenbild mit Deko, gemessen im gerenderten 2×-Bild (tmp-tests/redesign/render/oeffnung-messen.mjs, docs/startseite-bilder.md):
 * [Mitte x, Oberkante des Rands y, lichte Weite innen, Außenweite des Rands] als Anteil der Bildbreite (x, Weiten) bzw. Bildhöhe (y).
 * Innen = gemessene Außenweite × Öffnung innen / Rand außen aus geometry.js (gleiche Konfiguration wie der Render).
 */
export const OEFFNUNG = {
  'hero-voronoi': [0.5, 0.0105, 0.3023, 0.3779], 'hero-twist': [0.5015, 0.0103, 0.324, 0.3784], 'design-flow': [0.5, 0.0106, 0.8417, 0.8879],
};
/**
 * Deko (public/img/startseite/<name>.svg): viewBox w × h; Vasenrand = Linie y = rand, dort laufen alle Halme/Äste in x = w/2 ± bund
 * (samt Strichstärke) gebündelt durch; darunter stehen sie in der Vase. ueber = Höhe der Fläche über dem Rand in Vasenbild-Höhen.
 */
export const DEKO = { pampas: { w: 300, h: 1000, rand: 400, bund: 11, ueber: 0.66 }, zweige: { w: 300, h: 1000, rand: 400, bund: 7, ueber: 0.72 } };
const DEKO_BODEN = 0.05;   // Boden innen ≈ 5 % der Bildhöhe über der Unterkante: tiefer wird die Deko abgeschnitten (nie auf dem Tisch)
/**
 * Lage der Deko in der Vase (alles relativ zur Vasen-Box = Bildmaße, skaliert also mit jeder Breite): Bund genau auf der Oberkante des
 * Rands und mittig in der Öffnung, höchstens 80 % der lichten Weite breit (sonst kleiner), unter dem Boden abgeschnitten.
 * → { x, hoehe, unten, clip, bund } (x, bund: Anteil der Bildbreite; hoehe, unten: Anteil der Bildhöhe; clip: Anteil der Deko-Höhe) | null
 */
export function dekoLage(bild, deko, ueber) {
  const o = OEFFNUNG[bild], d = DEKO[deko], [b, h] = BILDER[bild] || [];
  if (!o || !d || !b) return null;
  const quer = b / h;                                  // Bildbreite in Bildhöhen
  let s = (ueber ?? d.ueber) / d.rand;                 // Bildhöhen je SVG-Einheit
  const grenze = 0.4 * o[2] * quer;                    // halbe Bundbreite höchstens 40 % der lichten Weite
  if (d.bund * s > grenze) s = grenze / d.bund;
  const hoehe = s * d.h, unten = (1 - o[1]) - s * (d.h - d.rand);
  return { x: o[0], hoehe, unten, clip: Math.max(0, (DEKO_BODEN - unten) / hoehe), bund: (2 * d.bund * s) / quer };
}

/** Feste Szenen: Vasen in Reihenfolge v1, v2 … (Lage, Höhe und Tiefe stehen je Breite in css/startseite-szenen.css) */
export const SZENEN = {
  hero: { buehne: true, vasen: [{ bild: 'hero-voronoi', deko: 'pampas', prio: true }, { bild: 'hero-orbit', sofort: true }, { bild: 'hero-twist', deko: 'zweige', sofort: true }] },
  banner: { buehne: true, vasen: [{ bild: 'banner-gravur' }] },   // Tropfen mit Hammerschlag und Gravur „Für Mia“ (geprägt, 12 mm)
  story: { vasen: [{ bild: 'story-flow' }] },
  'kachel-gestalten': { vasen: [{ bild: 'hero-voronoi', deko: 'pampas', ueber: 0.42 }] },   // flacher: die Vase steht in der Kachel höher
  'kachel-designs': { vasen: [{ bild: 'design-orbit' }, { bild: 'design-flow', deko: 'zweige' }] },
  uhren: { vasen: [] },
};

// ---------------------------------------------------------------------------
// Bausteine
// ---------------------------------------------------------------------------
/** <img> einer Vase (1×/2× über srcset, Maße gegen Layout-Sprung); dekorativ (alt="") — die Szene trägt den Namen bzw. ist aria-hidden */
export function vasenBild(name, { prio = false, sofort = false } = {}) {
  const [b, h] = BILDER[name] || [0, 0];
  const img = document.createElement('img');
  img.className = 'ss-b-bild';
  img.alt = '';
  img.width = Math.round(b / 2); img.height = Math.round(h / 2);
  img.decoding = 'async';
  if (prio) img.fetchPriority = 'high'; else if (!sofort) img.loading = 'lazy';
  img.src = `${BILD_ORDNER}${name}-1x.webp`;
  img.srcset = `${BILD_ORDNER}${name}-1x.webp 1x, ${BILD_ORDNER}${name}.webp 2x`;
  img.addEventListener('error', () => { img.closest('.ss-b-v')?.remove(); }, { once: true });   // fehlt die Datei: nur Wand
  return img;
}
/** Deko hinter dem Vasenbild: kommt aus der Öffnung (dekoLage), ist sonst überall vom Vasenkörper verdeckt — bei Voronoi nur durch die Zellen
 *  zu sehen. Ohne gemessene Öffnung keine Deko. */
function dekoBild(name, bild, ueber, sofort) {
  const lage = dekoLage(bild, name, ueber);
  if (!lage) return null;
  const img = document.createElement('img');
  img.className = `ss-b-deko ss-b-${name}`;
  img.alt = ''; img.width = DEKO[name].w / 2; img.height = DEKO[name].h / 2; img.decoding = 'async';
  const pz = (v) => `${(v * 100).toFixed(2)}%`;
  img.style.setProperty('--d-x', pz(lage.x));
  img.style.setProperty('--d-h', pz(lage.hoehe));
  img.style.setProperty('--d-u', pz(lage.unten));
  img.style.setProperty('--d-clip', pz(lage.clip));
  if (!sofort) img.loading = 'lazy';
  img.src = `${BILD_ORDNER}${name}.svg`;
  img.addEventListener('error', () => img.remove(), { once: true });
  return img;
}
/** Eine Vase mit Schatten (und Deko) — Lage über CSS-Variablen (--x Mitte in %, --y Abstand der Unterkante vom Boden in %, --h Höhe in %) */
function vase({ bild, deko, ueber, prio, sofort, stil }, i) {
  const [b, h] = BILDER[bild];
  const el = document.createElement('div');
  el.className = `ss-b-v ss-b-v${i + 1}`;
  el.style.aspectRatio = `${b} / ${h}`;
  if (stil) for (const [k, v] of Object.entries(stil)) el.style.setProperty(k, v);
  const schatten = document.createElement('span');
  schatten.className = 'ss-b-schatten';
  el.append(schatten);
  const dekoEl = deko && DEKO[deko] ? dekoBild(deko, bild, ueber, prio || sofort) : null;
  if (dekoEl) el.append(dekoEl);
  el.append(vasenBild(bild, { prio, sofort }));
  return el;
}
function buehne(szene, vasen, mitBuehne) {
  const huelle = document.createElement('div');
  huelle.className = mitBuehne ? 'ss-b-buehne' : 'ss-b-buehne ss-b-voll';
  const strahl = document.createElement('span');
  strahl.className = 'ss-b-strahl';
  huelle.append(strahl, ...vasen.map(vase));
  szene.replaceChildren(huelle);
  szene.classList.add('ss-b-gefuellt');
}

// ---------------------------------------------------------------------------
// Kuratierte Entwürfe ⇄ Bilder
// ---------------------------------------------------------------------------
const KONFIG_FELDER = ['preset', 'height', 'width', 'pattern', 'ribs', 'depth', 'twist'];
const gleich = (a, b) => (typeof a === 'number' || typeof b === 'number' ? Math.abs(Number(a) - Number(b)) < 1e-6 : a === b);
/**
 * Bild zu einer Konfiguration (z. B. eines Galerie-Entwurfs): nur wenn sie GENAU einem kuratierten Entwurf (STUDIO_DESIGNS) entspricht —
 * Form, Maße, Oberfläche, Farbe; mit Gravur oder anderem Verlauf/Rand nicht (das Bild würde etwas anderes zeigen) → 'design-<id>' | null
 */
export function bildFuerKonfig(cfg) {
  if (!cfg || typeof cfg !== 'object' || (cfg.product && cfg.product !== 'vase')) return null;
  if (String(cfg.text || '').trim()) return null;
  if ((cfg.rim || 'glatt') !== 'glatt' || (cfg.flow || 'spirale') !== 'spirale') return null;
  for (const d of STUDIO_DESIGNS) {
    const c = d.config;
    if (!KONFIG_FELDER.every((k) => gleich(cfg[k], c[k]))) continue;
    if ((cfg.color || '') !== d.color) continue;
    if (c.preset === 'eigene' && JSON.stringify(cfg.customPoints || null) !== JSON.stringify(c.customPoints)) continue;
    return BILDER[`design-${d.id}`] ? `design-${d.id}` : null;
  }
  return null;
}

/** Gruppe aus Entwürfen (Set): maßstäblich (mm), die höchste in der Mitte; nur wenn ALLE Einträge ein Bild haben, sonst leer */
function gruppe(eintraege, { hoeheMax = 62, breite = [24, 76] } = {}) {
  const bilder = eintraege.map((e) => bildFuerKonfig(e?.config));
  if (bilder.length < 2 || bilder.some((b) => !b)) return [];
  const n = Math.min(4, bilder.length);
  const liste = bilder.slice(0, n).map((bild) => ({ bild, mm: BILDER[bild][2] })).sort((a, b) => b.mm - a.mm);
  const reihe = n === 2 ? [liste[0], liste[1]] : n === 3 ? [liste[2], liste[0], liste[1]] : [liste[2], liste[0], liste[1], liste[3]];
  const maxMm = liste[0].mm;
  const xs = n === 2 ? [38, 63] : n === 3 ? [breite[0], 50, breite[1]] : [16, 38, 62, 84];
  const ys = [9, 11, 7.5, 9.5];
  return reihe.map((v, i) => ({ bild: v.bild, stil: { '--x': `${xs[i]}%`, '--y': `${ys[i]}%`, '--h': `${(hoeheMax * v.mm / maxMm).toFixed(2)}%`, 'z-index': String(20 - Math.round(ys[i])) } }));
}

// ---------------------------------------------------------------------------
// Szenen füllen
// ---------------------------------------------------------------------------
let daten = Promise.resolve(null);
async function fuelle(szene) {
  if (szene.dataset.ssGefuellt) return;
  szene.dataset.ssGefuellt = '1';
  const name = szene.dataset.ssSzene;
  szene.classList.add(`ss-b-${name}`);
  if (SZENEN[name]) { buehne(szene, SZENEN[name].vasen, SZENEN[name].buehne); return; }
  if (name === 'karte') {
    const bild = szene.dataset.ssDesign && BILDER[`design-${szene.dataset.ssDesign}`] ? `design-${szene.dataset.ssDesign}` : null;
    if (bild) buehne(szene, [{ bild }], false);
    return;
  }
  if (name === 'sets' || name === 'kachel-sets') {
    const d = await daten;
    const sets = d?.sets || [];
    const set = sets.find((s) => s.id === szene.dataset.ssSet) || sets[0];
    const vasen = set ? gruppe(set.eintraege || [], name === 'sets' ? { hoeheMax: 60 } : { hoeheMax: 50, breite: [26, 74] }) : [];
    if (vasen.length) buehne(szene, vasen, false);
  }
}
/** Alle noch leeren Szenen unter root füllen (auch für Module, die Szenen nachträglich einsetzen) */
export function fuelleSzenen(root = document) {
  const liste = root.matches?.('[data-ss-szene]') ? [root] : [];
  liste.push(...(root.querySelectorAll?.('[data-ss-szene]') || []));
  for (const s of liste) fuelle(s).catch((err) => console.warn('Szene', s.dataset.ssSzene, err));
}

// ---------------------------------------------------------------------------
// Hero: Preiszeile (wahr, statt Sternen ohne Kundenstimmen), Kacheln, Banner-Knopf
// ---------------------------------------------------------------------------
/** „Vasen ab 24,90 € · zzgl. Versand“ (günstigste bestellbare Variante, pricing.js abPreis — dieselbe Rechnung wie Warenkorb und Server) */
function heroPreis() {
  const el = $('#ss-hero-preis');
  if (!el) return;
  try {
    const ab = abPreis('vase');
    if (!ab) { el.hidden = true; return; }
    el.innerHTML = `Vasen ab <span class="ss-preis">${fmt(ab.unit)}</span> <span class="ss-b-versand">${versandHTML({ kurz: true })}</span>`;
    el.hidden = false;
  } catch { el.hidden = true; }
}
/** Alle Entwürfe zeigen wie „Alle Designs ansehen“ (js/startseite.js: Link mit data-ss-alle-designs — ohne Einträge lädt er /entwuerfe) */
function zuAllenEntwuerfen() {
  const alle = $('a[data-ss-alle-designs]');
  if (alle) alle.click(); else location.href = '/entwuerfe';
}
/**
 * Kachel „Beliebte Designs“ springt wie Kopf und Hero zum Karussell (#ss-designs, Anker); ist es aus (keine freigegebenen Entwürfe), zu allen
 * Entwürfen. Kachel „Sets“ nur, wenn es Sets gibt; ist der Abschnitt (noch) aus, führt sie ebenso zu allen Entwürfen statt ins Leere.
 */
function kacheln() {
  $('#ss-b-kachel-designs a')?.addEventListener('click', (ev) => {
    if ($('#ss-designs') && !$('#ss-designs').hidden) return;
    ev.preventDefault();
    zuAllenEntwuerfen();
  });
  const sets = $('#ss-b-kachel-sets');
  if (!sets) return;
  daten.then((d) => { sets.hidden = !(d?.sets || []).length; });
  sets.querySelector('a')?.addEventListener('click', (ev) => {
    if ($('#sets') && !$('#sets').hidden) return;
    ev.preventDefault();
    zuAllenEntwuerfen();
  });
}
/** Banner „Jetzt gestalten“ (ab 701 px; am Handy übernimmt js/ss-handy-konfigurator.js): Schritt „Gravur“ des Konfigurators öffnen
 *  (vorhandener Reiter .mtab[data-tab="gravur"], falls es ihn gibt) und zur Gravur führen — zum Textfeld, wenn es sichtbar ist, sonst zum
 *  Schalter „Persönliche Gravur“ (nie selbst einschalten: die Gravur kostet Aufpreis). Mit Maus und Tastatur wie bisher: Sprung zum Anker
 *  #gestalten, dann Fokus ins Feld (Tastatur und Vorlesen landen direkt dort; der Fokus holt das Feld ins Bild). Am Touchgerät (iPad, Handy
 *  quer) kein Fokus — er holte dort die Tastatur mitten in den Sprung (startseite-daten.js fokusSelbst): statt des Ankers EIN weicher Sprung
 *  direkt zum Feld, danach ein kurzer Ring darum; ein Tipp öffnet die Tastatur. Mit Maus ab 450 ms nach dem Klick, dann bis 1,5 s lang,
 *  sobald das Feld sichtbar ist (der Reiterwechsel braucht einen Moment). */
function bannerGravur() {
  document.addEventListener('click', (ev) => {
    if (!ev.target.closest?.('[data-ss-gravur]')) return;
    const selbst = fokusSelbst(ev.detail === 0);
    if (!selbst) ev.preventDefault();   // Touch: kein Anker-Sprung (und keine Adresse #gestalten), sondern gleich zum Feld
    $('.mtab[data-tab="gravur"]')?.click();
    let n = 0;
    const versuch = () => {
      const ziel = [$('#i-text'), $('#c-gravur')].find((f) => f && f.offsetParent && !f.disabled);
      if (!ziel) { if (++n < 12) setTimeout(versuch, 100); return; }
      if (selbst) { ziel.focus(); return; }
      ziel.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      nachDemScrollen(() => hervorheben(ziel));
    };
    setTimeout(versuch, selbst ? 450 : 50);
  });
}

/**
 * Story: das Bildzeichen über der Eyebrow wird einmal „gedruckt“, wenn es zu ≥ 90 % im Bild steht (dieselbe Animation wie die Story der
 * Handy-Seite: Keyframes sm-* aus studio.css, Regeln css/startseite-szenen.css .ss-b-druck; tools/check-story-druck.mjs). Bei reduzierter
 * Bewegung oder ohne IntersectionObserver kein .ss-b-bereit — das Zeichen steht dann einfach da.
 */
function druckZeichen() {
  const mark = $('.ss-b-druck'), svg = mark?.querySelector('svg');
  if (!svg || matchMedia('(prefers-reduced-motion: reduce)').matches || typeof IntersectionObserver !== 'function') return;
  mark.classList.add('ss-b-bereit');
  // unten 10 % frei; am Handy mindestens 96 px — dort liegt die Gestalten-Leiste (≈ 80 px) über der Seite, sonst entstünden Fuß und erste
  // Schichten bei 320 × 568 / 360 × 740 verdeckt hinter ihr
  const unten = matchMedia('(max-width: 700px)').matches ? `${Math.round(Math.max(innerHeight * 0.1, 96))}px` : '10%';
  const io = new IntersectionObserver((es) => {
    const e = es[es.length - 1];
    if (e.isIntersecting && e.intersectionRatio >= 0.9) { mark.classList.add('ss-b-drucken'); io.disconnect(); }
  }, { rootMargin: `0px 0px -${unten} 0px`, threshold: [0.5, 0.9, 1] });
  io.observe(svg);
}

export function init(kontext) {
  daten = kontext?.daten || daten;
  fuelleSzenen(document);
  druckZeichen();
  new MutationObserver((liste) => {
    for (const m of liste) for (const n of m.addedNodes) if (n.nodeType === 1) fuelleSzenen(n);
  }).observe(document.querySelector('main') || document.body, { childList: true, subtree: true });
  kacheln();
  bannerGravur();
  // erst mit Preisen, dann noch einmal, sobald app.js die Farben gesetzt hat (Farbaufpreise; „auf Anfrage“ zählt nicht als bestellbar)
  (kontext?.preise || Promise.resolve()).then(() => {
    heroPreis();
    let n = 0;
    const warte = () => { if (getColors().length) heroPreis(); else if (++n < 40) setTimeout(warte, 250); };
    warte();
  });
  onAktionEnde(heroPreis);
}

// nur für Prüfungen/Doku: Liste der Szenen-Namen
export const SZENEN_NAMEN = [...Object.keys(SZENEN), 'karte', 'sets', 'kachel-sets'];
