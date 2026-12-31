// formsam — Desktop-Startseite: Suche „Was suchst du?“ im Kopf (#ss-suche-feld, Ergebnisliste #ss-suche-liste) — Team designs.
// Rein im Browser, ohne Server-Suche: Formen (die kuratierten Entwürfe der Formenwelt), Oberflächen, Farben, Galerie-Entwürfe (Titel,
// Ersteller, Beschreibung), häufige Fragen (content.json) und wichtige Seiten/Funktionen. Ergebnisse als Liste unter dem Feld
// (combobox + listbox: ↑/↓ wählen, Enter öffnet, Escape schließt bzw. leert, Tab verlässt), Anzahl als Live-Region für Screenreader.
// Jeder Treffer tut etwas Echtes: Form/Oberfläche/Farbe in den Konfigurator laden, Entwurf öffnen (Detail-Dialog), Seite oder Abschnitt
// ansteuern, Dialog öffnen. Alle Texte aus Konten (Titel, Anzeigenamen) nur über esc().
import { $, $$, esc } from './startseite-daten.js';
import { STUDIO_DESIGNS, designConfig } from './studio-designs.js';
import { MUSTER_LABEL, getPricing, getColors, fmtPlus } from './pricing.js';
import { galerieDetail } from './galerie.js';
import { openAnfrage } from './anfrage.js';

const MAX = 8;
const TYP = { form: 'Form', oberflaeche: 'Oberfläche', farbe: 'Farbe', entwurf: 'Entwurf', frage: 'Frage', seite: 'Seite' };
/** Suchtext vereinheitlichen: klein, ohne Akzente, ß/Umlaute wie ss/ae/oe/ue (beide Schreibweisen finden einander) */
export const norm = (s) => String(s ?? '').toLowerCase().replace(/ß/g, 'ss').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
  .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const reduziert = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------------------
// Ziele
// ---------------------------------------------------------------------------
function hin(sel) {
  const el = typeof sel === 'string' ? $(sel) : sel;
  if (!el || el.hidden || !el.getClientRects().length) return false;
  el.scrollIntoView({ behavior: reduziert() ? 'auto' : 'smooth', block: 'start' });
  return true;
}
const gestalten = () => hin('#gestalten') || hin('#konfigurator');
const seite = (url) => () => { location.href = url; };
const klick = (sel) => () => { $(sel)?.click(); };
/** Muster im Konfigurator wählen (vorhandener Knopf: Standardtiefe, Neuberechnung, Preis wie ein Klick dort) */
const oberflaeche = (k) => () => { $(`.pattern-btn[data-pattern="${k}"]`)?.click(); gestalten(); };
const farbe = (id) => () => { $(`#swatches .swatch[data-id="${CSS.escape(id)}"]`)?.click(); gestalten(); };

/** Wichtige Seiten und Funktionen (Titel, Zusatz, Suchwörter, Ziel); sichtbar() = nur, wenn es das gerade gibt */
function seiten() {
  return [
    { titel: 'Vasen gestalten', zusatz: 'Konfigurator', worte: 'konfigurator gestalten entwerfen vase eigene form 3d', tun: gestalten },
    { titel: 'Gravur', zusatz: 'Name oder kurzer Text im Konfigurator', worte: 'gravur text name schrift personalisieren geschenk', tun: () => { $('.mtab[data-tab="gravur"]')?.click(); gestalten(); } },
    { titel: 'Beliebte Designs', zusatz: 'Aus der Galerie', worte: 'designs galerie beliebt entwuerfe vorlagen', tun: () => hin('#ss-designs') || $('#ss-kopf a[data-ss-alle-designs], a[data-ss-alle-designs]')?.click() },
    { titel: 'Alle Entwürfe', zusatz: 'Zum Nachbestellen', worte: 'community entwuerfe galerie alle nachbestellen', tun: () => { const a = $('a[data-ss-alle-designs]'); if (a) a.click(); else location.href = '/entwuerfe'; } },
    { titel: 'Sets', zusatz: 'Mehrere Vasen zusammen bestellen', worte: 'set sets trio duo kombiniert zusammen', sichtbar: () => !$('#sets')?.hidden, tun: () => hin('#sets') },
    { titel: 'Lampenschirme', zusatz: 'Neu – Form, Oberfläche und Farbe selbst gestalten', worte: 'lampe lampen lampenschirm lampenschirme schirm schirme leuchte leuchten pendelleuchte haengelampe licht fassung e27 led neu', tun: seite('/lampen') },   // Lampen
    { titel: 'Häufige Fragen', zusatz: 'FAQ', worte: 'faq fragen hilfe antworten', tun: seite('/faq') },
    { titel: 'So funktioniert es', zusatz: 'Gestalten, bestellen, gedruckt geliefert', worte: 'so funktioniert es ablauf schritte wie geht', tun: seite('/faq#so-gehts') },
    { titel: 'Über formsam', zusatz: 'Schicht für Schicht', worte: 'ueber formsam julian gruender story geschichte', tun: () => hin('#ss-story') },
    { titel: 'Mit formsam Geld verdienen', zusatz: 'Empfehlen & verdienen', worte: 'geld verdienen empfehlen provision empfehlungsprogramm mitmachen', sichtbar: () => !$('#geld-verdienen')?.hidden, tun: () => hin('#geld-verdienen') },
    { titel: 'Kontakt', zusatz: 'E-Mail und Anfrage', worte: 'kontakt email mail schreiben telefon', tun: () => hin('#ss-kontakt') },
    { titel: 'Individuelles Angebot', zusatz: 'Andere Größe, Stückzahl, Farbe', worte: 'angebot individuell sonderwunsch anfrage groesse stueckzahl', tun: () => openAnfrage({ anlass: 'angebot' }) },
    { titel: 'Mein Konto', zusatz: 'Anmelden, Bestellungen', worte: 'konto anmelden login registrieren bestellungen passwort', tun: klick('#account-btn') },
    { titel: 'Warenkorb', zusatz: '', worte: 'warenkorb korb kasse bestellen', tun: klick('#cart-btn') },
    { titel: 'Design-Listen', zusatz: 'Zum Beispiel für Hochzeiten', worte: 'listen liste hochzeit wunschliste', tun: klick('[data-open-lists]') },
    { titel: 'Design-Code eingeben', zusatz: '', worte: 'design code eingeben laden teilen', tun: klick('[data-open-code="enter"]') },
    { titel: 'Versand & Zahlung', zusatz: 'Lieferzeit, Versandkosten, Zahlarten', worte: 'versand lieferung lieferzeit versandkosten zahlung zahlarten paypal ueberweisung vorkasse', tun: seite('/versand') },
    { titel: 'AGB', zusatz: '', worte: 'agb geschaeftsbedingungen', tun: seite('/agb') },
    { titel: 'Datenschutz', zusatz: '', worte: 'datenschutz dsgvo daten', tun: seite('/datenschutz') },
    { titel: 'Impressum', zusatz: '', worte: 'impressum anbieter adresse', tun: seite('/impressum') },
    { titel: 'Widerrufsbelehrung', zusatz: '', worte: 'widerruf widerrufsbelehrung rueckgabe', tun: seite('/widerruf') },
    { titel: 'Vertrag widerrufen', zusatz: '', worte: 'vertrag widerrufen widerruf erklaeren', tun: seite('/widerruf#widerrufen') },
    { titel: 'Teilnahmebedingungen', zusatz: 'Galerie und Empfehlungsprogramm', worte: 'teilnahmebedingungen mitmachen bedingungen', tun: seite('/mitmachen') },
  ].map((x) => ({ ...x, typ: 'seite' }));
}

let faq = null;   // Fragen aus content.json (einmal geladen)
function ladeFaq() {
  faq ??= fetch('/content.json').then((r) => (r.ok ? r.json() : null)).then((c) => (Array.isArray(c?.faq) ? c.faq : [])).catch(() => []);
  return faq;
}
const ohneHtml = (s) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&shy;/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** Alle Einträge (bei jeder Suche frisch: Galerie, Farben und Sichtbarkeiten ändern sich) */
async function eintraege(quellen) {
  const muster = getPricing()?.muster || {};
  const formen = STUDIO_DESIGNS.map((d) => ({ typ: 'form', titel: d.name, zusatz: d.description, worte: `${d.description} ${d.id} form`, tun: () => window.dispatchEvent(new CustomEvent('ovju:studio-design', { detail: designConfig(d) })) }));
  const oberflaechen = Object.entries(MUSTER_LABEL).map(([k, name]) => ({ typ: 'oberflaeche', titel: name, zusatz: +muster[k] > 0 ? `Aufpreis ${fmtPlus(+muster[k])}` : '',
    worte: `${k} ${k === 'gehaemmert' ? 'hammerschlag' : ''} ${k === 'skelett' ? 'offen zellen' : ''} oberflaeche muster struktur`, tun: oberflaeche(k) }));
  const farben = getColors().filter((c) => c && c.id && c.active !== false).map((c) => ({ typ: 'farbe', titel: c.name, zusatz: c.aufAnfrage ? 'auf Anfrage' : c.finish === 'metall' ? 'metallic' : c.finish === 'glanz' ? 'glänzend' : 'matt',
    worte: `${c.id} farbe ${c.finish || ''}`, tun: farbe(c.id) }));
  const entwuerfe = (quellen.galerie?.() || []).map((e) => ({ typ: 'entwurf', titel: e.titel, zusatz: e.von ? `von ${e.von}` : 'formsam-Entwurf',
    worte: `${e.von || 'formsam'} ${e.beschreibung || ''} entwurf design`, tun: () => galerieDetail(e.id) || seite(`/?entwurf=${encodeURIComponent(e.id)}`)() }));
  // Satz zum Druckdatei-Download (<span data-stl-download>) nur, solange der Download erlaubt ist — wie /faq (lib/seiten.js faqHtml)
  const antwort = (a) => (getPricing()?.stlDownload === false ? String(a ?? '').replace(/<span data-stl-download>[^<]*<\/span>/g, '') : a);
  const fragen = (await ladeFaq()).map((f, i) => ({ typ: 'frage', titel: ohneHtml(f.q), zusatz: 'Häufige Fragen', worte: ohneHtml(antwort(f.a)).slice(0, 400), tun: seite(`/faq#frage-${i + 1}`) }));
  return [...seiten().filter((s) => !s.sichtbar || s.sichtbar()), ...formen, ...oberflaechen, ...farben, ...entwuerfe, ...fragen];
}

/**
 * Treffer bewerten: alle Wörter der Suche müssen vorkommen (Titel, Zusatz oder Suchwörter); Titel-Anfang zählt am meisten, dann ein
 * Wort-Anfang im Titel, dann irgendwo im Titel, dann nur in Zusatz/Suchwörtern. Gleichstand: Reihenfolge der Quellen.
 */
export function suchen(liste, q, max = MAX) {
  const woerter = norm(q).split(' ').filter(Boolean);
  if (!woerter.length) return [];
  const out = [];
  liste.forEach((x, i) => {
    const t = norm(x.titel), rest = `${norm(x.zusatz)} ${norm(x.worte)}`;
    let punkte = 0;
    for (const w of woerter) {
      if (t.startsWith(w)) punkte += 8;
      else if (` ${t}`.includes(` ${w}`)) punkte += 5;
      else if (t.includes(w)) punkte += 3;
      else if (` ${rest}`.includes(` ${w}`)) punkte += 2;
      else if (rest.includes(w)) punkte += 1;
      else return;
    }
    out.push({ x, punkte, i });
  });
  return out.sort((a, b) => b.punkte - a.punkte || a.i - b.i).slice(0, max).map((o) => o.x);
}

// ---------------------------------------------------------------------------
// Bedienung (combobox)
// ---------------------------------------------------------------------------
export function initSuche(quellen = {}) {
  const feld = $('#ss-suche-feld'), liste = $('#ss-suche-liste');
  if (!feld || !liste) return;
  const status = document.createElement('p');
  status.className = 'ss-unsichtbar';
  status.id = 'ss-suche-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  feld.closest('.ss-suche')?.append(status);
  let treffer = [], aktiv = -1, lauf = 0;

  const zu = () => {
    liste.hidden = true;
    feld.setAttribute('aria-expanded', 'false');
    feld.removeAttribute('aria-activedescendant');
    aktiv = -1;
  };
  const markieren = (i) => {
    aktiv = i;
    $$('[role="option"]', liste).forEach((o, j) => o.setAttribute('aria-selected', String(j === i)));
    const o = liste.querySelector(`#ss-suche-o-${i}`);
    if (o) { feld.setAttribute('aria-activedescendant', o.id); o.scrollIntoView({ block: 'nearest' }); } else feld.removeAttribute('aria-activedescendant');
  };
  const ausfuehren = (i) => {
    const t = treffer[i];
    if (!t) return;
    zu();
    feld.value = '';
    status.textContent = '';
    feld.blur();
    try { t.tun(); } catch (err) { console.error('Suche:', err); }
  };
  const zeigen = async () => {
    const q = feld.value;
    const mein = ++lauf;
    if (!norm(q)) { treffer = []; liste.innerHTML = ''; status.textContent = ''; zu(); return; }
    const alle = await eintraege(quellen);
    if (mein !== lauf) return;   // inzwischen weitergetippt
    treffer = suchen(alle, q);
    liste.innerHTML = treffer.length
      ? treffer.map((t, i) => `<li role="option" id="ss-suche-o-${i}" aria-selected="false" class="ss-d-treffer" data-i="${i}"><span class="ss-d-treffer-titel">${esc(t.titel)}</span><span class="ss-d-treffer-typ">${esc(TYP[t.typ] || '')}${t.zusatz ? ` · ${esc(t.zusatz)}` : ''}</span></li>`).join('')
      : '<li class="ss-d-keine" role="presentation">Nichts gefunden. Versuch es mit einer Form, einer Oberfläche oder einer Frage.</li>';
    liste.hidden = false;
    feld.setAttribute('aria-expanded', 'true');
    status.textContent = treffer.length ? `${treffer.length} ${treffer.length === 1 ? 'Ergebnis' : 'Ergebnisse'}` : 'Keine Ergebnisse';
    markieren(treffer.length ? 0 : -1);
  };

  feld.addEventListener('input', zeigen);
  feld.addEventListener('focus', () => { if (norm(feld.value)) zeigen(); ladeFaq(); });
  feld.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (liste.hidden) { zeigen(); return; }
      if (!treffer.length) return;
      markieren((aktiv + (ev.key === 'ArrowDown' ? 1 : -1) + treffer.length) % treffer.length);
    } else if (ev.key === 'Enter') {
      if (!liste.hidden && aktiv >= 0) { ev.preventDefault(); ausfuehren(aktiv); }
    } else if (ev.key === 'Escape') {
      if (!liste.hidden) { ev.preventDefault(); ev.stopPropagation(); zu(); } else if (feld.value) { ev.preventDefault(); feld.value = ''; status.textContent = ''; }
    } else if (ev.key === 'Tab') zu();
  });
  // Maus: mousedown statt click, damit der Fokus nicht vorher wegspringt (blur schließt sonst die Liste)
  liste.addEventListener('mousedown', (ev) => {
    const o = ev.target.closest('[role="option"]');
    if (!o) return;
    ev.preventDefault();
    ausfuehren(+o.dataset.i);
  });
  liste.addEventListener('mousemove', (ev) => { const o = ev.target.closest('[role="option"]'); if (o && +o.dataset.i !== aktiv) markieren(+o.dataset.i); });
  feld.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== feld) zu(); }, 120));
  // Suchformular-Absenden (Enter ohne Liste) tut nichts Fremdes
  feld.closest('form')?.addEventListener('submit', (ev) => ev.preventDefault());
}
