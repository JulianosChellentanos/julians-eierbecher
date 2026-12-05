// formsam — Startseite (Neugestaltung nach Chris' Entwurf), eine Gestaltung für alle Breiten: Gerüst. index.html lädt dieses Modul immer
// (tmp-tests/redesign/handy-plan.md). Aufgaben hier:
//   • Plätze: „Entwürfe zum Nachbestellen“ (#entwuerfe) und „Mit formsam Geld verdienen“ (#geld-verdienen) an ihre Stelle in der
//     Reihenfolge der Startseite ziehen (gleiche Elemente, gleiche Skripte galerie.js/empfehlung.js)
//   • „Alle Designs“: /entwuerfe, /?entwurf=, /?von= und Links mit data-ss-alle-designs zeigen #entwuerfe (body.ss-alle-designs)
//   • Kopf: Entdecken-Menü (auf/zu, Escape, Klick daneben), Konto und Warenkorb lösen die vorhandenen Knöpfe aus (#account-btn, #cart-btn),
//     Zähler und Namen spiegeln deren Stand
//   • Kopf am Handy (bis 700 px): Menü-Blatt (<dialog> mit derselben Navigation), Suche als Feld über die volle Breite, Kopf gleitet im
//     angedockten Konfigurator weg — Vertrag für die anderen Bereiche: body.ss-menue-offen, body.ss-suche-offen, body.ss-kopf-weg
//     (dann --ss-kopf-oben: 0), Ereignis „ss:kopf“ bei jeder Änderung der Kopflage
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
menueBlatt();
sucheHandy();
kopfWeg();
fuss();
dialoge();
for (const [name, modul] of Object.entries({ bilder, konfigurator, designs, vertrauen })) {
  try { modul.init?.(kontext); } catch (err) { console.error(`Startseite (${name}):`, err); }
}

/**
 * #entwuerfe und #geld-verdienen an ihre Plätze in der Reihenfolge der Startseite (Knoten werden verschoben, Verweise der Skripte bleiben
 * gültig) — auf allen Breiten gleich, ohne Breitenabfrage.
 */
function plaetze() {
  for (const [el, platz] of [[$('#entwuerfe'), $('#ss-alle-designs-platz')], [$('#geld-verdienen'), $('#ss-geld-platz')]]) {
    if (el && platz && el.parentNode !== platz) platz.append(el);
  }
}

/** Die vollständige Entwürfe-Galerie erscheint erst auf Wunsch (alle Breiten) */
function alleDesigns() {
  const q = new URLSearchParams(location.search);
  if (location.pathname.replace(/\/+$/, '') === '/entwuerfe' || q.has('entwurf') || q.has('von')) document.body.classList.add('ss-alle-designs');
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest?.('[data-ss-alle-designs]');
    const ew = $('#entwuerfe');
    if (!a || !ew || ew.hidden) return;   // ohne Einträge: normaler Link (/vasen, Produktliste vom Server)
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

  // Konto: vorhandener Knopf (auth.js öffnet Anmeldung bzw. Konto) — Name für Screenreader aus dessen Beschriftung; am Handy dieselbe
  // Beschriftung sichtbar in der Konto-Zeile des Menü-Blatts (#ss-menue-konto)
  const konto = $('#ss-konto'), alt = $('#account-btn'), zeile = $('#ss-menue-konto'), zeileText = $('#ss-menue-konto-text');
  if (konto && alt) {
    konto.addEventListener('click', () => alt.click());
    zeile?.addEventListener('click', () => alt.click());
    const spiegel = () => {
      const an = alt.classList.contains('logged-in'), name = alt.querySelector('.ab-txt')?.textContent.trim() || '';
      const text = an ? `Mein Konto${name ? ` (${name})` : ''}` : 'Anmelden';
      konto.setAttribute('aria-label', text);
      konto.classList.toggle('angemeldet', an);
      if (zeileText && zeileText.textContent !== text) zeileText.textContent = text;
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
 * Menü-Blatt am Handy (#ss-menue-knopf → <dialog id="ss-menue-blatt">, nur bis 700 px sichtbar): modal (Top Layer über Preis- und
 * Gestalten-Leiste, Hintergrund inert, Fokus bleibt im Blatt und geht beim Schließen von selbst an den Menü-Knopf zurück). Die Navigation
 * des Kopfs (nav.ss-nav mit der Entdecken-Liste — EIN Markup für alle Breiten, IDs bleiben eindeutig, alle Bindungen bleiben) wird beim
 * Öffnen ins Blatt gehängt und beim Schließen an ihre Stelle im Kopf zurück. Escape, die Zurück-Taste (eigener Verlaufseintrag wie das
 * Vollbild in mobile.js) und ein Tipp auf die Abdunklung schließen. Ein Link oder Knopf im Blatt schließt erst das Blatt (Verlaufseintrag
 * wieder weg) und wird danach an seiner Stelle noch einmal ausgelöst — so wirken alle vorhandenen Handler unverändert (Sprungziele,
 * data-open-lists/-code, data-anfrage, data-ss-alle-designs, Konto). body.ss-menue-offen solange offen.
 */
function menueBlatt() {
  const blatt = $('#ss-menue-blatt'), knopf = $('#ss-menue-knopf'), platz = $('#ss-menue-platz'), nav = $('#ss-kopf .ss-nav'), zu = $('#ss-menue-zu');
  if (!blatt || !knopf || !platz || !nav) return;
  if (typeof blatt.showModal !== 'function') { knopf.hidden = true; return; }   // sehr alte Browser: ohne Blatt (Navigation über den Fuß)
  const heim = nav.parentNode, nachbar = nav.nextElementSibling;
  let eintrag = false, danach = null, wiederherstellen = null;
  // Die Aktion erst im nächsten Task: Ein Seitenwechsel (/uhren) mitten im popstate der Rückkehr bräche Chrome ab, und die Rückkehr stellte
  // danach die alte Scrollhöhe wieder her (Sprungziele wie #gestalten blieben oben). Solange unser Eintrag steht, merkt sich der Eintrag
  // darunter deshalb keine Scrollhöhe (scrollRestoration manual — mit offenem Blatt scrollt die Seite ohnehin nicht); danach wie vorher.
  const weiter = () => setTimeout(() => {
    if (wiederherstellen) { try { history.scrollRestoration = wiederherstellen; } catch { /* egal */ } wiederherstellen = null; }
    const f = danach; danach = null; f?.();
  }, 0);
  knopf.addEventListener('click', () => {
    if (blatt.open) return;
    schliesseMenue();
    platz.append(nav);
    blatt.showModal();
    zu?.focus();
    knopf.setAttribute('aria-expanded', 'true');
    document.body.classList.add('ss-menue-offen');
    try {
      wiederherstellen = history.scrollRestoration; history.scrollRestoration = 'manual';
      history.pushState({ ...(history.state || {}), ssMenue: 1 }, ''); eintrag = true;
    } catch { eintrag = false; }
  });
  blatt.addEventListener('close', () => {
    heim.insertBefore(nav, nachbar);
    knopf.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('ss-menue-offen');
    if (eintrag && history.state?.ssMenue) { history.back(); return; }   // popstate führt „danach“ aus
    eintrag = false;
    weiter();
  });
  addEventListener('popstate', () => {
    if (!eintrag) return;
    eintrag = false;
    if (blatt.open) blatt.close(); else weiter();
  });
  blatt.addEventListener('click', (ev) => {
    if (!blatt.open) return;
    if (ev.target === blatt) { blatt.close(); return; }   // Abdunklung (.ss-h-blatt-in füllt das Blatt ganz)
    const z = ev.target.closest?.('a[href], button');
    if (!z || !blatt.contains(z)) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    if (z !== zu) danach = () => z.click();
    blatt.close();
  }, true);
  // Wird das Fenster breiter als 700 px (Drehen), gibt es das Blatt nicht mehr: schließen (index.html lädt dann neu)
  matchMedia('(min-width: 701px)').addEventListener?.('change', (ev) => { if (ev.matches && blatt.open) blatt.close(); });
}

/**
 * Suche am Handy: die Lupe (#ss-suche-knopf) öffnet unter dem Kopf ein Feld über die volle Breite (body.ss-suche-offen, Fokus ins Feld);
 * „Abbrechen“, Escape (bei geschlossener Trefferliste) und Verlassen des Felds schließen es wieder. Suchen, Trefferliste und Ausführen
 * bleiben ganz bei js/ss-suche.js (nach einem Treffer verlässt der Fokus das Feld → zu).
 */
function sucheHandy() {
  const knopf = $('#ss-suche-knopf'), feld = $('#ss-suche-feld'), box = feld?.closest('.ss-suche'), abbrechen = $('#ss-suche-zu'), liste = $('#ss-suche-liste');
  if (!knopf || !feld || !box) return;
  const offen = () => document.body.classList.contains('ss-suche-offen');
  const setze = (an) => { document.body.classList.toggle('ss-suche-offen', an); knopf.setAttribute('aria-expanded', String(an)); };
  const schliessen = (fokus) => {
    if (!offen()) return;
    if (feld.value) { feld.value = ''; feld.dispatchEvent(new Event('input')); }
    setze(false);
    if (fokus) knopf.focus();
  };
  knopf.addEventListener('click', () => { if (offen()) { schliessen(true); return; } setze(true); feld.focus(); });
  abbrechen?.addEventListener('click', () => schliessen(true));
  feld.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && offen() && (!liste || liste.hidden)) { ev.preventDefault(); schliessen(true); } });
  feld.addEventListener('blur', () => setTimeout(() => {
    const a = document.activeElement;
    if (offen() && !box.contains(a) && a !== knopf) schliessen(false);
  }, 150));
  matchMedia('(min-width: 701px)').addEventListener?.('change', (ev) => { if (ev.matches) setze(false); });
}

/**
 * Kopf am Handy im angedockten Konfigurator weg (body.konf-stuck von mobile.js → body.ss-kopf-weg, nur bis 700 px, nicht bei offenem
 * Menü oder offener Suche): CSS schiebt ihn nach oben weg und setzt --ss-kopf-oben auf 0, damit Bühne und Reiter oben kleben.
 * „ss:kopf“ meldet die Änderung (wie kopfHoehe) — Team a richtet sich danach (handy-plan.md, Vertrag des Kopfs).
 * Unterhalb des Konfigurators kommt er zurück: mobile.js lässt konf-stuck dort stehen (der Sentinel liegt weiter über dem Fenster),
 * ss-handy-konfigurator.js setzt aber body.m-konf-out, sobald vom Panel nichts mehr zu bedienen ist (die Preisleiste fährt im selben
 * Moment aus) — ohne diese Bedingung fehlten Menü, Suche und Warenkorb in allen Abschnitten danach.
 */
function kopfWeg() {
  const handy = matchMedia('(max-width: 700px)'), b = document.body;
  let weg = false;
  const pruefen = () => {
    const neu = handy.matches && b.classList.contains('konf-stuck') && !b.classList.contains('m-konf-out')
      && !b.classList.contains('ss-menue-offen') && !b.classList.contains('ss-suche-offen');
    if (neu === weg) return;
    weg = neu;
    b.classList.toggle('ss-kopf-weg', neu);
    window.dispatchEvent(new Event('ss:kopf'));
  };
  new MutationObserver(pruefen).observe(b, { attributes: true, attributeFilter: ['class'] });
  handy.addEventListener?.('change', pruefen);
  pruefen();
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
 * Dialoge (Warenkorb, Kasse, Bestätigung, Konto, Listen, Design-Code, Anfrage, Entwürfe, Fotos) und der Toast vollständig im
 * Designsystem — das Aussehen (Ecken 2 px, Links in Tinte, Reiter und Pillen wie Chips) steht in css/startseite-dialoge.css, hier die
 * Texte: keine farbigen Emoji (Knöpfe, Überschriften, summary, Hinweise, Platzhalter; „🗑“ wird ein Linien-Icon), keine Ausrufezeichen
 * („Bestellung eingegangen.“, Knopf „Schließen“ statt „Super!“). cart.js, auth.js, lists.js & Co. schreiben diese Texte bei jeder Änderung
 * neu — daher je Dialog ein MutationObserver (die eigene Änderung löst ihn noch einmal aus, ändert dann aber nichts mehr). Gilt auf allen
 * Breiten (die Linien-Icons der alten Handy-Seite kamen aus mobile-home.js, gelöscht am 05.12.2026).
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
    // Hersteller = Anbieter (wie Impressum) — Herstellerangabe nach GPSR Art. 19, wie in der Kasse (cart.js fillShopInfo, [data-hersteller])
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
