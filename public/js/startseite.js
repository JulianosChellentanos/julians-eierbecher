// formsam — Desktop-Startseite (Neugestaltung nach Chris' Entwurf, ab 701 px): Gerüst. index.html lädt dieses Modul nur ab 701 px
// (darunter bleibt die Handy-Startseite mit mobile-home.js unverändert). Aufgaben hier:
//   • Plätze: „Entwürfe zum Nachbestellen“ (#entwuerfe) und „Mit formsam Geld verdienen“ (#geld-verdienen) an ihre Desktop-Stelle ziehen
//     (gleiche Elemente, gleiche Skripte galerie.js/empfehlung.js — am Handy bleiben sie, wo sie sind)
//   • „Alle Designs“: /entwuerfe, /?entwurf=, /?von= und Links mit data-ss-alle-designs zeigen #entwuerfe (body.ss-alle-designs)
//   • Kopf: Entdecken-Menü (auf/zu, Escape, Klick daneben), Konto und Warenkorb lösen die vorhandenen Knöpfe aus (#account-btn, #cart-btn),
//     Zähler und Namen spiegeln deren Stand
//   • Dialoge und Toast: Texte ohne farbige Emoji und Ausrufezeichen, Linien-Icon statt 🗑 (Gestaltung: css/startseite.css „Dialoge“)
//   • Fuß: Jahr, Steuerhinweis (pricing.js ustText), tatsächliche Zahlarten (PayPal nur, wenn aktiv), Hersteller (GPSR), Social-Links
//   • Team-Module (ss-bilder/-konfigurator/-designs/-vertrauen.js) je einmal mit init(kontext) starten — ein Fehler dort hält nichts anderes auf
import { preiseGeladen, ustText } from './pricing.js';
import { ladeStartseite, esc, sichereUrl, textOhneEmoji, textOhneAusruf, $, $$ } from './startseite-daten.js';
import * as bilder from './ss-bilder.js';
import * as konfigurator from './ss-konfigurator.js';
import * as designs from './ss-designs.js';
import * as vertrauen from './ss-vertrauen.js';

const kontext = { daten: ladeStartseite(), preise: preiseGeladen };

// Dialoge (dialoge() unten): Texte der Kundschaft bleiben, wie sie sind: Listen-, Entwurfs- und Anzeigenamen, Beschreibungen, Eingaben (dazu alles in „…“, textOhneAusruf)
const ROH = '.ls-card-name, .ls-title h2, #ew-m-titel, .ew-m-beschr, .ew-von, .ew-acc-main > b, input, textarea, code, output, script, style';
// Knöpfe, die nur aus einem Emoji bestehen → Linien-Icon (1,5 px, Tinte); ihr Name steht in aria-label/title
const ICON = {
  '🗑': '<svg class="ss-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10.5 11v5.5M13.5 11v5.5"/></svg>',
};

plaetze();
alleDesigns();
kopf();
fuss();
dialoge();
for (const [name, modul] of Object.entries({ bilder, konfigurator, designs, vertrauen })) {
  try { modul.init?.(kontext); } catch (err) { console.error(`Startseite (${name}):`, err); }
}

/**
 * #entwuerfe und #geld-verdienen an ihre Plätze der Desktop-Reihenfolge (Knoten werden verschoben, Verweise der Skripte bleiben gültig).
 * Die Plätze sind .nur-desktop: Wird das Fenster später schmaler als 701 px, lädt die Seite neu (index.html) — solange ein Dialog das
 * Neuladen aufschiebt, kommen beide an ihre alte Stelle der Handy-Seite zurück (Merker-Kommentar), sonst verschwänden sie dort.
 */
function plaetze() {
  const paare = [[$('#entwuerfe'), $('#ss-alle-designs-platz')], [$('#geld-verdienen'), $('#ss-geld-platz')]].filter(([el, platz]) => el && platz);
  const merker = paare.map(([el]) => { const m = document.createComment(`Platz am Handy: #${el.id}`); el.before(m); return m; });
  const desktop = matchMedia('(min-width: 701px)');
  const ordnen = () => paare.forEach(([el, platz], i) => {
    if (desktop.matches) { if (el.parentNode !== platz) platz.append(el); } else if (merker[i].nextSibling !== el) merker[i].after(el);
  });
  ordnen();
  desktop.addEventListener?.('change', ordnen);
}

/** Desktop zeigt die vollständige Entwürfe-Galerie erst auf Wunsch (am Handy steht sie immer im Seitenfluss) */
function alleDesigns() {
  const q = new URLSearchParams(location.search);
  if (location.pathname.replace(/\/+$/, '') === '/entwuerfe' || q.has('entwurf') || q.has('von')) document.body.classList.add('ss-alle-designs');
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest?.('[data-ss-alle-designs]');
    const ew = $('#entwuerfe');
    if (!a || !ew || ew.hidden) return;   // ohne Einträge: normaler Link (/entwuerfe)
    ev.preventDefault();
    schliesseMenue();
    document.body.classList.add('ss-alle-designs');
    ew.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
  });
}

// ---------------------------------------------------------------------------
// Kopf
// ---------------------------------------------------------------------------
function schliesseMenue(fokusZurueck = false) {
  const knopf = $('#ss-entdecken-knopf'), menue = $('#ss-entdecken-menue');
  if (!knopf || menue.hidden) return;
  menue.hidden = true;
  knopf.setAttribute('aria-expanded', 'false');
  if (fokusZurueck) knopf.focus();
}
function kopf() {
  kopfHoehe();
  const knopf = $('#ss-entdecken-knopf'), menue = $('#ss-entdecken-menue');
  if (knopf && menue) {
    knopf.addEventListener('click', () => {
      const auf = menue.hidden;
      menue.hidden = !auf;
      knopf.setAttribute('aria-expanded', String(auf));
      if (auf) menue.querySelector('a, button')?.focus();
    });
    menue.addEventListener('click', (ev) => { if (ev.target.closest('a, button')) schliesseMenue(); });
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !menue.hidden) schliesseMenue(true); });
    document.addEventListener('pointerdown', (ev) => { if (!ev.target.closest?.('.ss-entdecken')) schliesseMenue(); });
    knopf.closest('.ss-entdecken').addEventListener('focusout', (ev) => { if (!ev.currentTarget.contains(ev.relatedTarget)) schliesseMenue(); });
  }

  // Konto: vorhandener Knopf (auth.js öffnet Anmeldung bzw. Konto) — Name für Screenreader aus dessen Beschriftung
  const konto = $('#ss-konto'), alt = $('#account-btn');
  if (konto && alt) {
    konto.addEventListener('click', () => alt.click());
    const spiegel = () => {
      const an = alt.classList.contains('logged-in'), name = alt.querySelector('.ab-txt')?.textContent.trim() || '';
      konto.setAttribute('aria-label', an ? `Mein Konto${name ? ` (${name})` : ''}` : 'Anmelden');
      konto.classList.toggle('angemeldet', an);
    };
    new MutationObserver(spiegel).observe(alt, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] });
    spiegel();
  }

  // Warenkorb: vorhandener Knopf (cart.js); Zähler aus #cart-count
  const korb = $('#ss-korb'), korbAlt = $('#cart-btn'), zahlAlt = $('#cart-count'), zahl = $('#ss-korb-zahl');
  if (korb && korbAlt) {
    korb.addEventListener('click', () => korbAlt.click());
    const spiegel = () => {
      const n = Math.max(0, parseInt(zahlAlt?.textContent || '0', 10) || 0);
      zahl.textContent = String(n);
      zahl.hidden = !n;
      korb.setAttribute('aria-label', `Warenkorb, ${n} Artikel`);
    };
    if (zahlAlt) new MutationObserver(spiegel).observe(zahlAlt, { childList: true, subtree: true, characterData: true });
    spiegel();
  }
}

/**
 * Höhe des klebenden Kopfs samt Unterkante → --ss-kopf-ist am body. Danach richten sich klebende Teile (Live-Vorschau, Sets-Bild) und
 * Sprungziele (--ss-kopf-oben, css/startseite.css): sie schließen bündig an die Unterkante an. Die festen Werte dort (85, 115, 111 px)
 * gelten bis zur ersten Messung; bricht die Navigation um (größere Schrift, schmales Fenster), stimmt es trotzdem. ss-konfigurator.js
 * hört auf „ss:kopf“ (Preisleiste: was oben verdeckt ist).
 */
function kopfHoehe() {
  const el = $('.ss-kopf');
  if (!el || typeof ResizeObserver !== 'function') return;
  let alt = '';
  new ResizeObserver(() => {
    const h = el.getBoundingClientRect().height;
    if (!h) return;
    const wert = `${Math.round(h * 100) / 100}px`;
    if (wert === alt) return;
    alt = wert;
    document.body.style.setProperty('--ss-kopf-ist', wert);
    window.dispatchEvent(new Event('ss:kopf'));
  }).observe(el);
}

// ---------------------------------------------------------------------------
// Dialoge
// ---------------------------------------------------------------------------
/**
 * Dialoge (Warenkorb, Kasse, Bestätigung, Konto, Listen, Design-Code, Anfrage, Entwürfe, Fotos) und der Toast am Desktop vollständig im
 * Designsystem — das Aussehen (Ecken 2 px, Links in Tinte, Reiter und Pillen wie Chips) steht in css/startseite.css „Dialoge“, hier die
 * Texte: keine farbigen Emoji (Knöpfe, Überschriften, summary, Hinweise, Platzhalter; „🗑“ wird ein Linien-Icon), keine Ausrufezeichen
 * („Bestellung eingegangen.“, Knopf „Schließen“ statt „Super!“). cart.js, auth.js, lists.js & Co. schreiben diese Texte bei jeder Änderung
 * neu — daher je Dialog ein MutationObserver (die eigene Änderung löst ihn noch einmal aus, ändert dann aber nichts mehr). Am Handy lädt
 * dieses Modul nicht: dort bleiben Emoji (mobile-home.js macht Linien-Icons daraus) und Wortlaut wie bisher.
 */
function dialoge() {
  const zu = $('#confirm-close');
  if (zu) zu.textContent = 'Schließen';
  for (const root of [...$$('dialog'), $('#toast')].filter(Boolean)) {
    new MutationObserver(() => dialogTexte(root)).observe(root, { childList: true, subtree: true, characterData: true });
    dialogTexte(root);
  }
}
function dialogTexte(root) {
  for (const k of $$('button, a', root)) {
    const t = k.textContent.trim();
    if (t && !k.firstElementChild && !textOhneEmoji(t).trim() && ICON[t.replace(/\uFE0F/g, '')]) k.innerHTML = ICON[t.replace(/\uFE0F/g, '')];
  }
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest(ROH) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const alt = n.nodeValue;
    if (!alt.trim()) continue;
    const neu = textOhneAusruf(textOhneEmoji(alt), !!n.parentElement?.closest('button, .btn, summary'));
    if (neu !== alt) n.nodeValue = neu;
  }
  for (const f of $$('input[placeholder], textarea[placeholder]', root)) {
    const p = textOhneEmoji(f.placeholder).trim();
    if (p !== f.placeholder) f.placeholder = p;
  }
}

// ---------------------------------------------------------------------------
// Fuß
// ---------------------------------------------------------------------------
function fuss() {
  const jahr = $('#ss-jahr');
  if (jahr) jahr.textContent = String(new Date().getFullYear());
  preiseGeladen.then((p) => {
    const ust = ustText(p);
    const steuer = $('#ss-fuss-steuer');
    if (steuer && ust) steuer.textContent = ust === 'inkl. MwSt.' ? 'Preise inkl. MwSt.' : 'Endpreise, keine USt. nach § 19 UStG';
    const pp = $('#ss-zahl-paypal');
    if (pp) pp.hidden = !p?.paypal?.enabled;
    // Hersteller = Anbieter (wie Impressum) — Herstellerangabe nach GPSR Art. 19, wie im Fuß der Handy-Seite (cart.js fillShopInfo)
    const a = p?.anbieter, h = $('#ss-hersteller');
    if (h && a && (a.street || a.email)) {
      const land = a.country && a.country !== 'Deutschland' ? a.country : '';
      h.textContent = `Hersteller: ${[a.name, a.owner, a.street, [a.zip, a.city].filter(Boolean).join(' '), land].filter(Boolean).join(', ')}${a.email ? ` · ${a.email}` : ''}`;
      h.hidden = false;
    }
  });
  kontext.daten.then((d) => {
    const links = (d.social || []).map((s) => ({ ...s, url: sichereUrl(s.url) })).filter((s) => s.url);
    const box = $('#ss-fuss-social'), liste = $('#ss-fuss-social-liste');
    if (!box || !liste) return;
    liste.innerHTML = links.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a></li>`).join('');
    box.hidden = !links.length;
  });
}
