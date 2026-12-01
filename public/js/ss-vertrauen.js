// formsam — Desktop-Startseite: Aktionsleiste/-block, Bewertungen, Siegel/Presse, Zuhause, Kontakt, Fuß — Team vertrauen.
// Lädt auf allen Breiten (js/startseite.js importiert es und ruft einmal init(kontext) auf; Fehler hier halten die anderen Teile nicht auf).
// kontext = { daten: Promise der öffentlichen Startseiten-Daten (GET /api/startseite, js/startseite-daten.js), preise: Promise von /api/pricing
// (pricing.js preiseGeladen) }. Gemeinsame Helfer: esc, sichereUrl, $, $$ aus ./startseite-daten.js; Preise: ./pricing.js.
//
// Am Handy (bis 700 px, gleiche Gestaltung in einer Spalte): Aktionsleiste in Kurzform (leisteHandy), Bewertungen als Wischreihe, Zuhause als
// Mosaik mit sizes (Gestaltung: Handy-Block am Ende von css/startseite-vertrauen.css). Die Fassung wird beim Laden gewählt — über 701 px
// hinweg lädt die Seite neu (index.html), daher genügt matchMedia beim Zeichnen.
//
// Grundsatz: nichts erfinden. Jeder Teil erscheint nur mit echten, im Admin gepflegten Daten — sonst bleibt er hidden:
//   • Aktionsleiste (#ss-leiste): laufende Aktion (pricing.js aktionenActive; „−15 %“ nur mit aktionProzentGueltig, § 11 PAngV; Countdown
//     „.aktion-countdown“ hält aktion.js aktuell) → sonst beworbener, gültiger Gutschein-Code (/api/startseite aktionCode) → sonst der neutrale
//     Satz des Gerüsts. Die Handy-Leiste #aktion-bar ist am Desktop aus (css/startseite-vertrauen.css).
//   • Aktionsblock (#ss-aktion): dieselben Angebote mit echten Bedingungen (Geltungsbereich, Ende, Mindestbestellwert, Kombinierbarkeit).
//   • Bewertungen (#ss-bewertungen, Hero-Zeile #ss-hero-bewertung, Fuß): nur mit Kundenstimmen samt Pflichthinweis (§ 5b Abs. 3 UWG); Anzahl
//     und Schnitt über ALLE Einträge (Server), Zitate nur mit Einwilligung. Sterne als Grafik mit Textalternative, Schnitt genau (4,8 → 96 %).
//   • Siegel/Presse (#ss-siegel): nur bestätigte Einträge, Link zum Nachweis.
//   • Zuhause (#ss-zuhause): nur mit Häkchen „Abschnitt auf der Startseite zeigen“ (/api/startseite zuhause.zeigen, Vorgabe aus); Fotos aus
//     Admin → Produktfotos & Galerie (Kategorie galerie), Überschrift nach Herkunft (Kund:innen oder eigene).
//   • Kontakt (#ss-kontakt): E-Mail, Telefon nur mit Häkchen, Erreichbarkeit nur, wenn gepflegt. Fuß: Bewertungszeile, Service-Links.
import { aktionenActive, aktionProzentGueltig, aktionScopeLabel, aktionText, aktionTextKurz, aktionMuster, onAktionEnde, fmt, discountTeaser } from './pricing.js';
import { esc, sichereUrl, $, $$ } from './startseite-daten.js';

const ZAHL1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const ZAHL = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const DATUM = new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
const ENDE = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const DATUM_KURZ = new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' });
const tag = (d) => new Date(`${d}T12:00:00Z`);
/** Am Handy bleiben Tag und Monat zusammen („3. | Dezember“ getrennt las sich schlecht): geschütztes Leerzeichen nach der Tageszahl; ab 701 px
 *  unverändert (Desktop pixelgleich; die Fassung wird beim Laden gewählt) */
const tagMonat = (t) => (handy() ? t.replace(/(\d{1,2}\.) (?=\p{L})/u, '$1\u00a0') : t);
/** „12. November 2026“ aus JJJJ-MM-TT ('' bei ungültigem Datum) */
export const datumText = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !Number.isNaN(tag(d).getTime()) ? tagMonat(DATUM.format(tag(d))) : '');
/** „Montag, 30. November um 23:59 Uhr“ (Ende einer Aktion, deutsche Zeit; am Handy Tag/Monat und Uhrzeit/„Uhr“ ohne Umbruch dazwischen) */
export const endeText = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? `${tagMonat(ENDE.format(new Date(t)))}${handy() ? '\u00a0' : ' '}Uhr` : ''; };
const PUNKT = '<span class="ss-t-punkt" aria-hidden="true">·</span>';
const NEUES_FENSTER = '<span class="ss-unsichtbar"> (öffnet in neuem Fenster)</span>';

// ---------------------------------------------------------------------------
// Sterne: Grafik (fünf Linien-Sterne, darüber die gefüllten bis zum genauen Schnitt) mit Textalternative
// ---------------------------------------------------------------------------
const STERN = 'M12 2.8l2.75 5.95 6.5.68-4.86 4.4 1.36 6.4L12 16.95l-5.75 3.28 1.36-6.4-4.86-4.4 6.5-.68z';
const sternReihe = (klasse) => `<svg class="${klasse}" viewBox="0 0 120 24" aria-hidden="true" focusable="false">${[0, 1, 2, 3, 4].map((i) => `<path transform="translate(${i * 24} 0)" d="${STERN}"/>`).join('')}</svg>`;
/** Sterne für einen Wert 0–5 (auch 4,8); label = Textalternative (z. B. „4,8 von 5 Sternen“) */
export function sterneHTML(wert, label) {
  const p = Math.round((Math.max(0, Math.min(5, Number(wert) || 0)) / 5) * 1000) / 10;
  return `<span class="ss-t-sterne" role="img" aria-label="${esc(label)}">${sternReihe('ss-t-sterne-leer')}<span class="ss-t-sterne-voll" style="width:${p}%">${sternReihe('')}</span></span>`;
}
/** „4,8“ */
export const schnittText = (s) => ZAHL1.format(Number(s) || 0);
const bewertungenWort = (n) => (n === 1 ? 'Bewertung' : 'Bewertungen');
/**
 * Überschrift der Bewertungen: „von Kund:innen“ nur, wenn ALLE Stimmen über die Bestellnummer einer abgeschlossenen Bestellung geprüft
 * sind (/api/startseite → bewertungen.geprueft) — die Behauptung, Bewertungen stammten von Käufer:innen, ist ohne angemessene Prüfung
 * stets unzulässig (UWG Anhang zu § 3 Abs. 3 Nr. 23b). Sonst neutral.
 */
export const bewertungenTitel = (b) => (b?.geprueft === true ? 'Das sagen Kund:innen.' : 'Stimmen zu formsam.');

// ---------------------------------------------------------------------------
// Angebote: laufende Aktion (Preise schon reduziert) und beworbener Gutschein-Code
// ---------------------------------------------------------------------------
/** Primäre laufende Aktion (höchster Rabatt) oder null */
const aktionJetzt = () => { try { return aktionenActive()[0] || null; } catch { return null; } };
/** „−15 % auf alles“ bzw. ohne gültige Prozentzahl (§ 11 PAngV) „Aktionspreise auf alles“ */
export function aktionAngebot(a) {
  return aktionProzentGueltig(a) ? `−${a.prozent} % ${aktionScopeLabel(a)}` : `Aktionspreise ${aktionScopeLabel(a)}`;
}
/** Wert eines Gutscheins: „10 %“ bzw. „5,00 €“ */
export const codeWert = (c) => (c.art === 'prozent' ? `${ZAHL.format(c.wert)} %` : fmt(c.wert));
/** Bedingungen eines Gutscheins — nur, was der Server beim Einlösen tatsächlich prüft (computeTotals) */
export function codeBedingungen(c) {
  return [
    'Code in der Kasse eingeben.',
    c.art === 'prozent' ? 'Gilt für den Warenwert, nicht für den Versand.' : 'Gilt für den Warenwert, nicht für den Versand, höchstens bis zu dessen Höhe.',
    c.mindestwert > 0 ? `Mindestbestellwert ${fmt(c.mindestwert)}.` : '',
    c.mitAktion ? '' : 'Nicht mit Aktionspreisen kombinierbar.',
    'Ein Code je Bestellung.',
  ].filter(Boolean).join(' ');
}
/** Bedingungen einer Aktion (den Geltungsbereich nennt schon der Satz darüber): automatisch im Preis, Bezugspreis (§ 11 PAngV), Mengenrabatt, Hinweis des Inhabers */
export function aktionBedingungen(a) {
  const mengen = discountTeaser('vase');
  return [
    'Der Rabatt ist im angezeigten Preis schon abgezogen, ein Code ist nicht nötig.',
    aktionProzentGueltig(a) ? 'Die Prozentangabe bezieht sich auf den niedrigsten Preis der letzten 30 Tage vor Beginn der Aktion.' : '',
    mengen ? (a.mengenrabatt ? 'Der Mengenrabatt gilt zusätzlich.' : 'Nicht zusätzlich zum Mengenrabatt – es gilt jeweils der günstigere Preis.') : '',
    a.hinweis ? String(a.hinweis) : '',
  ].filter(Boolean).join(' ');
}

let daten = null;   // Antwort von /api/startseite (oder LEER)

const handy = () => typeof matchMedia === 'function' && matchMedia('(max-width: 700px)').matches;
const normal = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
/**
 * Name einer Aktion für die Handy-Leiste: ohne Ausrufezeichen („Black Week!!!“ → „Black Week“); leer, wenn er nur den Geltungsbereich
 * wiederholt („Auf Alles“ neben „−15 % auf alles“) — wie die frühere Handy-Leiste (mobile-home.js). Die Daten im Admin bleiben unverändert.
 */
export function kurzName(a) {
  const name = String(a?.name || '').replace(/\s*!+/g, '').replace(/\s+/g, ' ').trim();
  return !name || normal(aktionAngebot(a)).includes(normal(name)) ? '' : name;
}
/**
 * Teile der Handy-Leiste (Kurzform, eine Zeile): [html, Rang] — Rang 0 bleibt immer, höhere Ränge fallen zuerst weg, solange die Leiste mehr
 * als eine Zeile braucht. Aktion: Name (2), Angebot samt Geltungsbereich (0 — „−15 %“ allein läse sich wie „auf alles“),
 * Kurz-Countdown (1, data-kurz: aktion.js frischt ihn als „noch 1 Tag 4 Std“ auf); Code: Wert und Code (0), Mindestbestellwert (1),
 * Gültigkeit (2). Immer „Details“ → Aktionsblock mit allen Bedingungen.
 */
export function leisteTeileHandy(a, c) {
  if (a) {
    const name = kurzName(a);
    return [
      ...(name ? [[`<b>${esc(name)}</b>`, 2]] : []),
      [`<span>${esc(aktionAngebot(a))}</span>`, 0],
      [`<span class="aktion-countdown" data-aktion-id="${esc(a.id)}" data-kurz>${esc(aktionTextKurz(a))}</span>`, 1],
    ];
  }
  if (!c) return [];
  return [
    [`<b>${esc(codeWert(c))} mit Code ${esc(c.code)}</b>`, 0],
    ...(c.mindestwert > 0 ? [[`<span>ab ${esc(fmt(c.mindestwert))}</span>`, 1]] : []),
    ...(c.gueltigBis && /^\d{4}-\d{2}-\d{2}$/.test(c.gueltigBis) ? [[`<span>bis ${esc(DATUM_KURZ.format(tag(c.gueltigBis)))}</span>`, 2]] : []),
  ];
}
/**
 * Handy-Leiste zeichnen und kürzen, bis sie in EINE Zeile passt (nach dem Laden der Schrift noch einmal) — so hoch wie die neutrale Leiste
 * im HTML (36 px): Kommt die Aktion nach dem Laden, rutscht nichts (vorher zwei Zeilen, 46 px: der Hero rutschte um 10 px, CLS bis 0,23).
 * Passt selbst Rang 0 nicht (sehr langer Geltungsbereich), erst enger gesetzt (.ss-t-eng), sonst ausnahmsweise zwei Zeilen; ein Trennpunkt
 * am Zeilenrand wird dann unsichtbar.
 */
function leisteHandy(el, a, c) {
  const teile = leisteTeileHandy(a, c);
  const details = '<a href="#ss-aktion">Details</a>';
  const zeichne = (rang) => { el.innerHTML = [...teile.filter(([, r]) => r <= rang).map(([h]) => h), details].join(PUNKT); };
  const zeilen = () => { const lh = parseFloat(getComputedStyle(el).lineHeight) || 15; return Math.round(el.getBoundingClientRect().height / lh); };
  // gemessen mit der längsten Kurzform des Countdowns — aktion.js zählt herunter („noch 2 Tage 3 Std“ → „noch 23 Std 59 Min“), die Zeile
  // bricht dabei nicht nachträglich um
  const passt = (rang) => { zeichne(rang); const cd = el.querySelector('.aktion-countdown'); if (cd) cd.textContent = 'noch 00 Tage 00 Std'; return zeilen() <= 1; };
  const passe = () => {
    el.classList.remove('ss-t-eng');
    let rang = 2;
    while (rang > 0 && !passt(rang)) rang--;
    zeichne(rang);
    if (zeilen() > 1) el.classList.add('ss-t-eng');
    const mitte = (x) => { const r = x?.getBoundingClientRect(); return r ? (r.top + r.bottom) / 2 : NaN; };   // „Details“ hat Innenabstand (Treffer)
    for (const p of el.querySelectorAll('.ss-t-punkt')) p.style.visibility = Math.abs(mitte(p.previousElementSibling) - mitte(p.nextElementSibling)) > 4 ? 'hidden' : '';
  };
  passe();
  document.fonts?.ready?.then(() => { if (el.isConnected && !el.hidden) passe(); });
}

/** Aktionsleiste: Aktion → Code → neutraler Satz (Gerüst, #ss-leiste-text bleibt im DOM, damit data-lieferzeit weiter gepflegt wird) */
function leiste() {
  const neutral = $('#ss-leiste-text'), box = $('#ss-leiste');
  if (!neutral || !box) return;
  let el = $('#ss-t-leiste-angebot');
  if (!el) {
    el = document.createElement('p');
    el.id = 'ss-t-leiste-angebot';
    el.className = 'ss-leiste-text ss-t-leiste-angebot';
    el.hidden = true;
    box.append(el);
  }
  const a = aktionJetzt(), c = daten?.aktionCode || null;
  const details = `${PUNKT}<a href="#ss-aktion">Angebotsdetails</a>`;
  const an = !!(a || c);
  if (an && handy()) {
    el.hidden = false;   // vor dem Messen sichtbar
    neutral.hidden = true;
    box.classList.add('ss-t-mit-angebot');
    leisteHandy(el, a, c);
    return;
  }
  if (a) {
    el.innerHTML = `<b>${esc(a.name)}</b>${PUNKT}<span>${esc(aktionAngebot(a))}</span>${PUNKT}<span class="aktion-countdown" data-aktion-id="${esc(a.id)}">${esc(aktionText(a))}</span>${details}`;
  } else if (c) {
    const bis = c.gueltigBis && /^\d{4}-\d{2}-\d{2}$/.test(c.gueltigBis) ? `${PUNKT}<span>bis ${esc(DATUM_KURZ.format(tag(c.gueltigBis)))}</span>` : '';
    const ab = c.mindestwert > 0 ? `${PUNKT}<span>ab ${esc(fmt(c.mindestwert))} Bestellwert</span>` : '';
    el.innerHTML = `<b>${esc(codeWert(c))} mit dem Code ${esc(c.code)}</b>${ab}${bis}${details}`;
  }
  el.hidden = !an;
  neutral.hidden = an;
  box.classList.toggle('ss-t-mit-angebot', an);
}

/** Aktionsblock: Aktion (und ggf. zusätzlich ein Code) bzw. nur der Code; ohne beides aus */
function aktionsblock() {
  const sec = $('#ss-aktion'), box = $('#ss-aktion-inhalt');
  if (!sec || !box) return;
  const a = aktionJetzt(), c = daten?.aktionCode || null;
  if (!a && !c) { sec.hidden = true; box.innerHTML = ''; return; }
  const muster = a && a.produkte !== 'eierbecher' && aktionMuster(a).length === 1 ? aktionMuster(a)[0] : '';
  const codeSatz = (x) => `${esc(codeWert(x))} ${x.art === 'prozent' ? 'auf deine Bestellung' : 'weniger auf deine Bestellung'} mit dem Code <b class="ss-t-code">${esc(x.code)}</b>.${x.gueltigBis ? ` Gültig bis ${esc(datumText(x.gueltigBis))}.` : ''}`;
  let eyebrow, satz, bedingung, extra = '';
  if (a) {
    eyebrow = esc(handy() ? String(a.name || '').replace(/\s*!+/g, '').trim() || a.name : a.name);   // am Handy ohne Ausrufezeichen wie in der Leiste
    satz = `${aktionProzentGueltig(a) ? `${a.prozent} % weniger ${esc(aktionScopeLabel(a))}` : `Aktionspreise ${esc(aktionScopeLabel(a))}`}. Bis ${esc(endeText(a.ende))}.`;
    bedingung = esc(aktionBedingungen(a));
    if (c) extra = `<p class="ss-t-aktion-extra">Außerdem: ${codeSatz(c)} <span class="ss-t-aktion-bed">${esc(codeBedingungen(c))}</span></p>`;
  } else {
    eyebrow = 'Gutschein';
    satz = codeSatz(c);
    bedingung = esc(codeBedingungen(c));
  }
  box.innerHTML = `<div class="ss-t-aktion">
    <p class="ss-eyebrow">${eyebrow}</p>
    <h2 class="ss-h2" id="ss-aktion-titel">Für dein Zuhause. Oder für jemand Besonderen.</h2>
    <p class="ss-t-aktion-satz">${satz}</p>
    <a class="ss-btn ss-btn-primaer" href="#gestalten"${muster ? ` data-ss-t-muster="${esc(muster)}"` : ''}>Mit Rabatt entdecken</a>
    <p class="ss-t-aktion-bed">${bedingung}</p>${extra}
  </div>`;
  sec.hidden = false;
}

/** Bewertungen: Abschnitt, Hero-Zeile, Fuß — alles aus denselben Daten (oder alles aus) */
function bewertungen() {
  const b = daten?.bewertungen;
  const sec = $('#ss-bewertungen'), box = $('#ss-bewertungen-inhalt'), hero = $('#ss-hero-bewertung');
  const fuss = $('#ss-t-fuss-bewertung'), fussLink = $('#ss-t-fuss-bewertungen');
  const gueltig = b && b.hinweis && Number(b.anzahl) > 0 && Number(b.schnitt) > 0;
  if (!gueltig) {
    for (const el of [sec, hero, fuss, fussLink]) if (el) el.hidden = true;
    return;
  }
  const z = schnittText(b.schnitt), n = Number(b.anzahl), label = `${z} von 5 Sternen`;
  const zusammen = `${z}/5 aus ${n} ${bewertungenWort(n)}`;
  if (hero) {
    hero.innerHTML = `<a class="ss-t-hero-bewertung" href="#ss-bewertungen">${sterneHTML(b.schnitt, label)}<span>${esc(zusammen)}</span></a>`;
    hero.hidden = false;
  }
  if (fuss) {
    fuss.innerHTML = `${sterneHTML(b.schnitt, label)}<a href="#ss-bewertungen"><b>${esc(z)}</b> von 5 Sternen aus ${n} ${bewertungenWort(n)}</a>`;
    fuss.hidden = false;
    const social = $('#ss-fuss-social');
    if (social) {
      social.hidden = false;
      // ohne Social-Links steht in der Spalte nur die Bewertung → Überschrift passend
      const titel = $('#ss-fuss-social-titel');
      if (titel && !$$('#ss-fuss-social-liste li').length) titel.textContent = 'Bewertungen';
    }
  }
  if (fussLink) fussLink.hidden = false;
  if (!sec || !box) return;
  const liste = Array.isArray(b.liste) ? b.liste : [];
  const karten = liste.map((e, i) => {
    const meta = [datumText(e.datum), e.ausBestellung ? 'Kauf geprüft' : ''].filter(Boolean).map(esc).join(PUNKT);
    return `<li class="ss-t-stimme"${i >= 4 ? ' data-ss-t-mehr hidden' : ''}><figure>
      ${sterneHTML(e.sterne, `${e.sterne} von 5 Sternen`)}
      <blockquote class="ss-t-zitat"><p>${esc(e.text)}</p></blockquote>
      <figcaption><span class="ss-t-name">${esc(e.name)}</span>${meta ? `<span class="ss-t-meta">${meta}</span>` : ''}</figcaption>
    </figure></li>`;
  }).join('');
  box.innerHTML = `<div class="ss-t-kopf">
      <p class="ss-eyebrow">Warum <span class="nm">formsam</span>?</p>
      <h2 class="ss-h2" id="ss-bewertungen-titel">${esc(bewertungenTitel(b))}</h2>
    </div>
    ${liste.length ? `<ul class="ss-t-stimmen ss-wischreihe${liste.length < 4 ? ' ss-t-wenige' : ''}" id="ss-t-stimmen">${karten}</ul>` : ''}
    <div class="ss-t-schnitt">
      ${sterneHTML(b.schnitt, label)}<p><span class="ss-t-schnitt-wert">${esc(z)}/5</span> <span class="ss-t-schnitt-anzahl">aus ${n} ${bewertungenWort(n)}</span></p>
      ${liste.length > 4 ? '<button type="button" class="ss-link ss-t-alle" aria-expanded="false" aria-controls="ss-t-stimmen">Alle Bewertungen ansehen</button>' : ''}
    </div>
    <p class="ss-t-hinweis"><b>Hinweis zu den Bewertungen:</b> ${esc(b.hinweis)} Anzahl und Durchschnitt zählen alle eingetragenen Kundenstimmen, auch die nicht gezeigten.</p>`;
  sec.hidden = false;
  kuerzen(box);
}
/** Lange Zitate auf sechs Zeilen kürzen, mit „Weiterlesen“ (nur, wo wirklich gekürzt wird) */
function kuerzen(root) {
  requestAnimationFrame(() => {
    for (const p of $$('.ss-t-zitat p', root)) {
      if (p.closest('[hidden]') || p.dataset.gemessen) continue;
      p.dataset.gemessen = '1';
      p.classList.add('ss-t-gekuerzt');
      if (p.scrollHeight <= p.clientHeight + 2) { p.classList.remove('ss-t-gekuerzt'); continue; }
      const id = `ss-t-z-${Math.random().toString(36).slice(2, 8)}`;
      p.id = id;
      const k = document.createElement('button');
      k.type = 'button'; k.className = 'ss-t-weiter'; k.textContent = 'Weiterlesen';
      k.setAttribute('aria-expanded', 'false'); k.setAttribute('aria-controls', id);
      p.closest('blockquote').after(k);
    }
  });
}

/** Siegel und Presse: zwei Gruppen nebeneinander, nur mit bestätigten Einträgen */
function siegel() {
  const sec = $('#ss-siegel'), box = $('#ss-siegel-inhalt');
  if (!sec || !box) return;
  const gruppe = (liste, id, titel) => {
    const items = (Array.isArray(liste) ? liste : []).filter((e) => e && e.name);
    if (!items.length) return '';
    const kachel = (e) => {
      const url = sichereUrl(e.url);
      const bild = typeof e.bild === 'string' && /^\/img\/gallery\/[\w.-]+$/.test(e.bild) ? e.bild : '';
      const inhalt = bild ? `<img src="${esc(bild)}" alt="${esc(e.name)}" loading="lazy" decoding="async" data-ss-t-name="${esc(e.name)}">` : `<span class="ss-t-logo-name">${esc(e.name)}</span>`;
      const zusatz = e.text ? `<span class="ss-t-logo-zusatz">${esc(e.text)}</span>` : '';
      return `<li>${url ? `<a class="ss-t-logo" href="${esc(url)}" target="_blank" rel="noopener">${inhalt}${NEUES_FENSTER}</a>` : `<span class="ss-t-logo">${inhalt}</span>`}${zusatz}</li>`;
    };
    return `<div class="ss-t-gruppe"><h2 class="ss-eyebrow ss-t-gruppe-titel" id="${id}">${titel}</h2><ul class="ss-t-logos" aria-labelledby="${id}">${items.map(kachel).join('')}</ul></div>`;
  };
  const html = gruppe(daten?.siegel, 'ss-t-siegel-titel', 'Siegel und Auszeichnungen') + gruppe(daten?.presse, 'ss-t-presse-titel', 'In der Presse');
  const link = $('#ss-t-fuss-siegel');
  if (!html) { sec.hidden = true; box.innerHTML = ''; if (link) link.hidden = true; return; }
  box.innerHTML = `<div class="ss-t-nachweise">${html}</div>`;
  // Logo fehlt (gelöscht, Netz): statt eines kaputten Bildes der Name
  for (const img of $$('img[data-ss-t-name]', box)) {
    img.addEventListener('error', () => { const s = document.createElement('span'); s.className = 'ss-t-logo-name'; s.textContent = img.dataset.ssTName; img.replaceWith(s); }, { once: true });
  }
  sec.hidden = false;
  if (link) {
    const s = !!daten?.siegel?.length, p = !!daten?.presse?.length;
    link.querySelector('a').textContent = s && p ? 'Siegel & Presse' : s ? 'Siegel' : 'Presse';
    link.hidden = false;
  }
}

/**
 * srcset/sizes eines „Zuhause“-Fotos, wenn es die Handy-Fassung gibt (/api/gallery → klein, 700 px breit; der Admin legt sie beim Hochladen
 * an): am Handy volle Breite (erstes Foto, ein übrig gebliebenes letztes) bzw. halbe Breite (Quadrate zu zweit, css/startseite-vertrauen.css),
 * ab 701 px immer das Original (Desktop unverändert). Ohne Handy-Fassung nur src.
 */
export function fotoQuellen(g, i, n) {
  const klein = typeof g?.klein === 'string' && /^\/img\/gallery\/[\w.-]+-700\.webp$/.test(g.klein) ? g.klein : '';
  if (!klein) return '';
  const breit = i === 0 || (i === n - 1 && i % 2 === 1);
  return ` srcset="${esc(klein)} 700w, ${esc(g.file)} 1200w" sizes="(max-width: 700px) ${breit ? 'calc(100vw - 40px)' : 'calc(50vw - 24px)'}, 1200px"`;
}
/** „formsam bei dir zuhause“ bzw. „Zuhause bei formsam“: Fotos der Kategorie galerie (wie die Handy-Seite), 2fr 1fr 1fr, höchstens fünf; aus ohne
 *  Fotos und solange das Häkchen „Abschnitt auf der Startseite zeigen“ (Admin → Startseite, zuhause.zeigen) fehlt — Vorgabe aus */
const istKi = (f) => /(^|[-_/])(ki|ai)([-_.]|$)/i.test(String(f).replace(/^.*\//, ''));
async function zuhause() {
  const sec = $('#ss-zuhause'), box = $('#ss-zuhause-inhalt');
  if (!sec || !box) return;
  if (daten?.zuhause?.zeigen !== true) { sec.hidden = true; box.innerHTML = ''; return; }
  let fotos = [];
  try {
    const r = await fetch('/api/gallery', { headers: { accept: 'application/json' } });
    fotos = r.ok ? await r.json() : [];
  } catch { fotos = []; }
  fotos = (Array.isArray(fotos) ? fotos : []).filter((g) => g && g.cat === 'galerie' && typeof g.file === 'string' && /^\/img\/gallery\/[\w.-]+$/.test(g.file)).slice(0, 5);
  if (!fotos.length) { sec.hidden = true; box.innerHTML = ''; return; }
  const kunden = daten?.zuhause?.kundenfotos === true;
  const insta = sichereUrl((daten?.social || []).find((s) => s.key === 'instagram')?.url || '');
  const kacheln = fotos.map((g, i) => {
    const ki = istKi(g.file);
    return `<li class="ss-t-foto"><img src="${esc(g.file)}"${fotoQuellen(g, i, fotos.length)} alt="Vase von formsam${kunden && !ki ? ' bei einer Kundin oder einem Kunden zuhause' : ''}${ki ? ' (KI-Inszenierung)' : ''}" loading="lazy" decoding="async">${ki ? '<mark class="ss-t-ki">KI-Inszenierung</mark>' : ''}</li>`;
  }).join('');
  box.innerHTML = `<div class="ss-kopfzeile">
      <div><p class="ss-eyebrow">Inspiration</p><h2 class="ss-h2" id="ss-zuhause-titel">${kunden ? 'formsam bei dir zuhause' : 'Zuhause bei formsam'}</h2></div>
      ${insta ? `<a class="ss-link" href="${esc(insta)}" target="_blank" rel="noopener"><span><span class="nm">formsam</span> auf Instagram</span>${NEUES_FENSTER}</a>` : ''}
    </div>
    <ul class="ss-t-fotos ss-t-fotos-${fotos.length}">${kacheln}</ul>`;
  // Foto nicht ladbar → Kachel weg (statt eines leeren Rahmens)
  for (const img of $$('.ss-t-foto img', box)) img.addEventListener('error', () => img.closest('li')?.remove(), { once: true });
  sec.hidden = false;
}

/** Kontakt: E-Mail als Link, Telefon nur mit Häkchen im Admin, Erreichbarkeit nur, wenn gepflegt */
function kontakt() {
  const k = daten?.kontakt || {};
  const mail = String(k.email || '').trim();
  const a = $('#ss-t-mail');
  if (a && mail && /^[^\s@<>"']+@[^\s@<>"']+$/.test(mail)) {
    a.textContent = mail;
    a.href = `mailto:${mail}`;
    a.closest('[data-kontakt-zeile]').hidden = false;
  }
  const tel = String(k.telefon || '').trim(), telLi = $('#ss-t-telefon');
  if (telLi) {
    const nr = tel.replace(/[^\d+]/g, '');
    telLi.hidden = !(tel && nr.length >= 5);
    if (!telLi.hidden) { const l = $('#ss-t-telefon-link'); l.textContent = tel; l.href = `tel:${nr}`; }
  }
  const er = $('#ss-t-erreichbar');
  if (er) { er.textContent = String(k.erreichbarkeit || ''); er.hidden = !k.erreichbarkeit; }
}

/** Klicks: „Alle Bewertungen“, „Weiterlesen“, „Mit Rabatt entdecken“ (betroffene Oberfläche im Konfigurator wählen) */
function klicks() {
  document.addEventListener('click', (ev) => {
    const alle = ev.target.closest?.('.ss-t-alle');
    if (alle) {
      const auf = alle.getAttribute('aria-expanded') !== 'true';
      for (const li of $$('#ss-t-stimmen [data-ss-t-mehr]')) li.hidden = !auf;
      alle.setAttribute('aria-expanded', String(auf));
      alle.textContent = auf ? 'Weniger zeigen' : 'Alle Bewertungen ansehen';
      if (auf) {
        // Fokus auf die erste neu gezeigte Stimme (Tastatur/Vorlesen lesen dort weiter)
        kuerzen($('#ss-bewertungen-inhalt'));
        const erste = $('#ss-t-stimmen [data-ss-t-mehr]');
        if (erste) { erste.tabIndex = -1; erste.focus({ preventScroll: true }); }
      }
      return;
    }
    const weiter = ev.target.closest?.('.ss-t-weiter');
    if (weiter) {
      const p = document.getElementById(weiter.getAttribute('aria-controls'));
      const auf = weiter.getAttribute('aria-expanded') !== 'true';
      p?.classList.toggle('ss-t-gekuerzt', !auf);
      weiter.setAttribute('aria-expanded', String(auf));
      weiter.textContent = auf ? 'Weniger' : 'Weiterlesen';
      return;
    }
    const rabatt = ev.target.closest?.('[data-ss-t-muster]');
    if (rabatt) {
      const m = rabatt.dataset.ssTMuster;
      // Oberfläche der Aktion im Konfigurator wählen (vorhandener Knopf, app.js) — nach dem Sprung, ohne sonst etwas zu ändern
      setTimeout(() => { const b = document.querySelector(`.pattern-btn[data-pattern="${CSS.escape(m)}"]`); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); }, 350);
    }
  });
}

/** Einmal aus js/startseite.js */
export function init(kontext) {
  klicks();
  const d = kontext?.daten || Promise.resolve(null), preise = kontext?.preise || Promise.resolve(null);
  d.then((x) => {
    daten = x;
    for (const f of [bewertungen, siegel, kontakt]) { try { f(); } catch (err) { console.error('Startseite (vertrauen):', err); } }
    zuhause().catch((err) => console.error('Startseite (vertrauen):', err));
  });
  // Angebote brauchen Preise (Aktionen) und Daten (Code); bei Ablauf oder neuer Aktion (pricing.js onAktionEnde) neu zeichnen
  Promise.all([d, preise]).then(() => {
    const neu = () => { try { leiste(); aktionsblock(); } catch (err) { console.error('Startseite (vertrauen):', err); } };
    neu();
    onAktionEnde(neu);
  });
}
