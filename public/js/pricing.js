// formsam — Preislogik (reine Rechnung, ohne DOM/Three): muss identisch zu priceItem() in server.js rechnen.
// Aufpreise kommen ausschließlich aus den öffentlichen APIs (/api/pricing: muster, farbschrift, gravur, volumen,
// aktionen + serverNow; /api/colors: aufpreis je Farbe) — hier gibt es keine festen Beträge.
//
// Aktionen (Rabatt in % auf den Stückpreis, zeitlich begrenzt): der Server liefert unter pricing.aktionen ALLE gerade
// laufenden Aktionen (pricing.aktion = die erste davon, Kompatibilität) und unter serverNow seine Uhrzeit. Jede Aktion
// hat einen Geltungsbereich: produkte ('alle' | 'vase' | 'eierbecher') und muster (Liste von Muster-Keys, leer = alle
// Oberflächen). Für eine Konfiguration gilt die ERSTE passende Aktion der nach Prozent sortierten Liste (bei Gleichstand
// der engere Geltungsbereich, dann der frühere Start). Die Restzeit wird mit der korrigierten Zeit (Server-Uhr − Client-Uhr
// beim Laden) gerechnet; eine abgelaufene Aktion zählt sofort nicht mehr.
//
// § 11 PAngV (Streichpreis = niedrigster Preis der letzten 30 Tage): referenzpreis(item) rechnet aus pricing.preisHistorie
// (Momentaufnahmen des Servers, siehe „Preis-Historie“ in server.js) den Tiefstpreis im Fenster [Aktionsbeginn − 30 Tage,
// Aktionsbeginn) und die Prozentangabe bezogen darauf; aktionProzentGueltig(a) sagt, ob die Prozentzahl der Aktion für
// ihren ganzen Geltungsbereich stimmt (nur dann nennen Banner und Badges sie). Mengenrabatte und Gutscheine zählen nicht.

// Lampenschirme (Produkt 'lampe'): Preis aus der Schirm-Konfiguration (lampen-produkt.js), kein Mengenrabatt, keine Aktionen.

import { lampenPreis } from './lampen-produkt.js';

let pricing = null; // Antwort von /api/pricing
let colors = [];    // Antwort von /api/colors (id, name, hex, finish, aufpreis)
let timeOffset = 0; // serverNow − Date.now() beim Laden (ms)
const endeHooks = []; // Re-Render-Callbacks, wenn eine Aktion abläuft (oder eine neue beginnt)

let preiseOk = () => {};
/** Erfüllt sich mit dem ersten Stand von /api/pricing (z. B. für die Desktop-Startseite, js/startseite.js) — lädt selbst nichts */
export const preiseGeladen = new Promise((ok) => { preiseOk = ok; });
export function setPricing(p) {
  pricing = p || null;
  const sn = Date.parse(pricing?.serverNow || '');
  timeOffset = Number.isFinite(sn) ? sn - Date.now() : 0;
  if (pricing) preiseOk(pricing);
}
export function getPricing() { return pricing; }
export function setColors(list) { colors = Array.isArray(list) ? list : []; }
export function getColors() { return colors; }
/** Aktuelle Zeit nach Server-Uhr (ms) */
export function serverTime() { return Date.now() + timeOffset; }

const r2 = (v) => Math.round(v * 100) / 100;
/** Betrag ≥ 0 auf Cent — wie euro() im Server, der jeden Preisbestandteil so rundet */
const eu = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? r2(n) : 0; };

export function fmt(v) {
  return (Number(v) || 0).toLocaleString('de-DE', { style: 'currency', currency: pricing?.currency || 'EUR' });
}
/** Kurzform für Badges: „+3 €“ bzw. „+2,50 €“ */
export function fmtPlus(v) {
  const n = Number(v) || 0;
  const s = Number.isInteger(n) ? String(n) : n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `+${s} €`;
}
/** Mehrzahl im Dativ für den Mengenrabatt-Hinweis („ab 2 gleichen Vasen“) */
const STAFFEL_WORT = { vase: 'Vasen', eierbecher: 'Eierbechern' };
/**
 * Mengenrabatt für die Preisbox und das Handy-Detailblatt: „ab 2 gleichen Vasen −10 % · ab 3 −15 %“ — der Rabatt gilt je Design
 * (gleiche Gestaltung mehrfach im Warenkorb), nicht für verschiedene Vasen zusammen (geschütztes Leerzeichen vor „%“)
 */
export function discountTeaser(product) {
  const tiers = (pricing?.products?.[product]?.discounts || []).filter((t) => +t.off > 0);
  // innerhalb einer Stufe geschützte Leerzeichen: umbrochen wird nur zwischen den Stufen („… −10 % ·“ / „ab 3 −15 %“)
  return tiers.map((t, i) => `ab\u00a0${t.qty}${i ? '' : `\u00a0gleichen\u00a0${STAFFEL_WORT[product] || 'Stück'}`}\u00a0−${t.off}\u00a0%`).join(' · ');
}

/** Mengenrabatt in % für qty nach einer Staffel [{ qty, off }] — höchster erreichter Satz */
function offAus(tiers, qty) {
  let off = 0;
  for (const t of (Array.isArray(tiers) ? tiers : [])) if (qty >= t.qty && t.off > off) off = t.off;
  return off;
}
export function discountFor(product, qty) {
  return offAus(pricing?.products?.[product]?.discounts, qty);
}

// ---------------------------------------------------------------------------
// Versandhinweis am Preis (§ 6 Abs. 1 Nr. 2 PAngV) — reine Anzeige aus pricing.shipping; die Rechnung (computeTotals auf dem
// Server, totals() in cart.js) bleibt unberührt. Überall derselbe Wortlaut: Konfigurator, Handy-Leiste, Hero, Karten, Sheets.
// ---------------------------------------------------------------------------
/** Euro kurz: ganze Beträge ohne Nachkommastellen („ab 39 € versandfrei“), sonst wie fmt() („4,90 €“) */
export function euroKurz(v) { return Number.isInteger(+v) ? `${+v}\u00a0€` : fmt(v); }
/** Versand immer frei? Ohne Pauschale oder mit Freigrenze ≤ 0 (wie computeTotals() im Server und AGB § 6) */
const versandFrei = (sh) => !(+sh.flat > 0) || !(+sh.freeFrom > 0);
/** „zzgl. 4,90 € Versand · ab 39 € versandfrei“ · ohne Versandkosten „Versandkostenfrei“ · ohne geladene Preise '' */
export function versandText(p = pricing) {
  const sh = p?.shipping;
  if (!sh || versandFrei(sh)) return p ? 'Versandkostenfrei' : '';
  return `zzgl. ${euroKurz(sh.flat)} Versand · ab ${euroKurz(sh.freeFrom)} versandfrei`;
}
/** Link auf „Versand & Zahlung“ — neuer Tab, damit das Design im Konfigurator offen bleibt */
const VERSAND_LINK = (txt) => `<a href="/versand" target="_blank" rel="noopener">${txt}</a>`;
/**
 * Versandhinweis als HTML mit Link zur Versandseite: lang „zzgl. <a>4,90 € Versand</a> · ab 39 € versandfrei“,
 * kurz (enge Stellen: Handy-Leiste, Karten, Hero) „zzgl. <a>Versand</a>“ — der Betrag steht auf der verlinkten Seite.
 * preis (Stückpreis, Lampenschirme): erreicht er allein schon die Freigrenze, steht „Versandkostenfrei“ — wie im Warenkorb.
 */
export function versandHTML({ kurz = false, preis = null } = {}, p = pricing) {
  const sh = p?.shipping;
  if (!sh) return '';
  if (versandFrei(sh) || (preis !== null && preis >= eu(sh.freeFrom))) return VERSAND_LINK('Versandkostenfrei');
  if (kurz) return `zzgl. ${VERSAND_LINK('Versand')}`;
  return `zzgl. ${VERSAND_LINK(`${euroKurz(sh.flat)} Versand`)} · ab ${euroKurz(sh.freeFrom)} versandfrei`;
}
/**
 * Versand und Gesamtbetrag wie computeTotals() im Server (AGB § 6): Versand frei, sobald der Warenwert nach Aktion und Mengenrabatt
 * (subtotal) die Freigrenze erreicht — gemessen VOR Set-Rabatt, Gutschein und Guthaben (ein Set macht die Bestellung so nie teurer);
 * setRabatt = Σ Set-Rabatte (setRabatte unten); couponOff = Abzug laut /api/quote (Rabatt höchstens der Warenwert nach Set-Rabatt,
 * Guthaben auch den Versand); total ≥ 0 (0 = nichts zu zahlen). anzahl = Positionen im Warenkorb (leer → kein Versand).
 */
export function summen(subtotal, couponOff = 0, anzahl = 1, p = pricing, setRabatt = 0) {
  const sh = p?.shipping || {};
  const shipping = !anzahl || versandFrei(sh) || subtotal >= eu(sh.freeFrom) ? 0 : eu(sh.flat);
  return { shipping, total: Math.max(0, r2(subtotal - (Number(setRabatt) || 0) + shipping - (Number(couponOff) || 0))) };
}
/** Prozent-Rabatt in ganzen Cent, kaufmännisch gerundet (Betrag und Satz je auf zwei Nachkommastellen) → Euro — auch Gutscheine im Server */
export const prozentAbzug = (betrag, prozent) => Math.round(Math.round(betrag * 100) * Math.round(prozent * 100) / 10000) / 100;

// ---------------------------------------------------------------------------
// Set-Preise (Admin → Startseite → Sets): eine Rechnung für Server (computeTotals, Admin-Vorschau) und Browser (Warenkorb, Kasse,
// Abschnitt „Sets“). Preisregel je Set: 'summe' (Summe der Entwürfe, Vorgabe) · 'prozent' (Set-Rabatt 1–50 % auf die Summe) · 'fest'
// (fester Setpreis in €). Bezug ist immer, was die Vasen gerade kosten (Stückpreis der Zeile nach Aktion und Mengenrabatt) — ein fester
// Setpreis, der darüber liegt, wirkt nicht (nie teurer als einzeln).
// ---------------------------------------------------------------------------
export const SET_PROZENT_MAX = 50;
/** Preisregel → { art: 'summe' } | { art: 'prozent', wert } | { art: 'fest', wert } — Unbrauchbares gilt als 'summe' (kein Rabatt) */
export function setPreisRegel(p) {
  const art = p && typeof p === 'object' ? p.art : null, w = Number(p?.wert);
  if (art === 'prozent' && Number.isInteger(w) && w >= 1 && w <= SET_PROZENT_MAX) return { art, wert: w };
  if (art === 'fest' && Number.isFinite(w) && w > 0 && Math.abs(w * 100 - Math.round(w * 100)) < 1e-6) return { art, wert: r2(w) };
  return { art: 'summe' };
}
/** Abzug für EIN Stück eines Sets: summe = Σ der berechneten Stückpreise seiner Vasen → € (≥ 0, ganze Cent). Ein fester Setpreis spart nie mehr
 *  als ein Set-Rabatt von SET_PROZENT_MAX % (Tippfehler-Bremse wie bei Prozent: „4,00“ statt „40,00“ verkauft das Set nicht für 4 €) */
export function setAbzug(regel, summe) {
  const r = setPreisRegel(regel), s = r2(Number(summe) || 0);
  if (!(s > 0)) return 0;
  if (r.art === 'prozent') return prozentAbzug(s, r.wert);
  if (r.art === 'fest') return Math.min(Math.max(0, r2(s - r.wert)), prozentAbzug(s, SET_PROZENT_MAX));
  return 0;
}
/** Wird ein fester Setpreis durch die Obergrenze von SET_PROZENT_MAX % gebremst (Admin-Vorschau: „prüf den Festpreis“)? */
export const setFestGedeckelt = (regel, summe) => {
  const r = setPreisRegel(regel), s = r2(Number(summe) || 0);
  return r.art === 'fest' && s > 0 && r2(s - r.wert) > prozentAbzug(s, SET_PROZENT_MAX);
};
/** Alle Reihenfolgen der Zahlen 0 … n−1, die gegebene (0, 1, 2, …) zuerst — höchstens SETS_MAX = 6 Sets, also ≤ 720 */
function reihenfolgen(n) {
  const out = [];
  const lauf = (rest, weg) => { if (!rest.length) { out.push(weg); return; } rest.forEach((x, i) => lauf([...rest.slice(0, i), ...rest.slice(i + 1)], [...weg, x])); };
  lauf(Array.from({ length: n }, (_, i) => i), []);
  return out;
}
/**
 * Set-Rabatte eines Warenkorbs (auch, wenn die Vasen einzeln hineingelegt wurden).
 *   sets   = [{ id, name, preis, eintraege: [Galerie-ID, …] }] — nur Sets, deren Entwürfe gerade alle freigegeben sind (Server: setsFuerPreise;
 *            Browser: /api/pricing → sets); Reihenfolge wie im Admin
 *   zeilen = [{ gid, qty, line }] je Warenkorb-Zeile — gid = Galerie-ID nur, wenn die Zeile unverändert dem Entwurf entspricht (gleiche
 *            Konfiguration samt Farbe, public/js/galerie-regel.js galerieSig), sonst null; line = Zeilenpreis nach Aktion und Mengenrabatt
 * Je Set: so viele Stück, wie vollständig im Warenkorb liegen — je Eintrag ein Stück aus einer Zeile mit dieser Galerie-ID (steht derselbe
 * Entwurf zweimal im Set, braucht ein Stück zwei davon). Ein Stück zählt nur für ein Set. Teilen sich Sets Entwürfe (etwa ein Duo als Teil
 * des Trios), gilt die Aufteilung, die insgesamt am meisten spart: jede Reihenfolge der betroffenen Sets wird durchgerechnet (höchstens
 * 6 Sets → ≤ 720 kleine Läufe), bei Gleichstand die Reihenfolge des Admins — so ist der Warenkorb nie teurer als der Setpreis, den der
 * Abschnitt „Sets“ für ein einzeln hineingelegtes Set nennt (setPreisVon). Stückpreise in ganzen Cent: line ÷ qty, der Rest der Cent auf
 * die ersten Stücke (zusammen genau der Zeilenpreis — n feste Setpreise ergeben so genau n × Festpreis). Abzug je Stück: setAbzug auf Σ
 * der Stückpreise; er wird für Provision und Erstattung anteilig nach Stückpreis auf die Zeilen verteilt.
 * → { sets: [{ id, name, anzahl, off }] (Reihenfolge des Admins), anteile: [€ je Zeile], namen: [[Set-Namen] je Zeile], summe }
 */
export function setRabatte(sets, zeilen) {
  const z = Array.isArray(zeilen) ? zeilen : [];
  const qty = z.map((x) => Math.max(0, Math.floor(Number(x?.qty) || 0)));
  // Stückpreise je Zeile in Cent: Basis line·100 ÷ qty (abgerundet), der Rest je 1 Cent auf die ersten Stücke
  const cent = z.map((x, i) => {
    const c = Math.round(Math.max(0, Number(x?.line) || 0) * 100), q = qty[i];
    if (!q) return [];
    const basis = Math.floor(c / q), uebrig = c - basis * q;
    return Array.from({ length: q }, (_, k) => basis + (k < uebrig ? 1 : 0));
  });
  // Zeilen je Galerie-ID (nur unveränderte Zeilen haben eine gid)
  const zeilenVon = new Map();
  z.forEach((x, i) => { if (x?.gid && qty[i] > 0) zeilenVon.set(x.gid, [...(zeilenVon.get(x.gid) || []), i]); });
  const vorrat = (gid) => (zeilenVon.get(gid) || []).reduce((t, i) => t + qty[i], 0);
  // Sets, die mindestens einmal vollständig im Warenkorb liegen und eine wirksame Regel haben (Admin-Reihenfolge, nr = Platz im Admin)
  const kandidaten = (Array.isArray(sets) ? sets : []).map((s, nr) => ({ s, nr, regel: setPreisRegel(s?.preis), ids: Array.isArray(s?.eintraege) ? s.eintraege : [] }))
    .filter(({ regel, ids }) => {
      if (regel.art === 'summe' || ids.length < 2) return false;
      const braucht = new Map();
      for (const id of ids) braucht.set(id, (braucht.get(id) || 0) + 1);
      return [...braucht].every(([id, n]) => vorrat(id) >= n);
    });
  /** Sets in der Reihenfolge reihe verteilen → { sets, anteile, namen, cent } */
  const verteilen = (reihe) => {
    const rest = [...qty], anteile = z.map(() => 0), namen = z.map(() => []), out = [];
    let gesamt = 0;
    for (const k of reihe) {
      const { s, nr, regel, ids } = kandidaten[k];
      let anzahl = 0, off = 0;
      for (;;) {
        const wahl = [];   // [Zeile, Stückpreis in Cent]
        for (const id of ids) {
          const i = (zeilenVon.get(id) || []).find((j) => rest[j] > 0);
          if (i === undefined) break;
          wahl.push([i, cent[i][qty[i] - rest[i]]]); rest[i]--;
        }
        const summeCent = wahl.reduce((t, [, c]) => t + c, 0);
        const abzug = wahl.length === ids.length ? setAbzug(regel, summeCent / 100) : 0;
        if (!(abzug > 0)) { for (const [i] of wahl) rest[i]++; break; }   // unvollständig bzw. wirkt nicht (Festpreis ≥ Summe): Vasen bleiben frei
        const summe = summeCent / 100;
        let verteilt = 0;
        wahl.forEach(([i, c], j) => {
          const a = j === wahl.length - 1 ? r2(abzug - verteilt) : r2(abzug * (c / 100) / summe);
          verteilt = r2(verteilt + a); anteile[i] = r2(anteile[i] + a);
          if (!namen[i].some((x) => x.nr === nr)) namen[i].push({ nr, name: s.name });
        });
        anzahl++; off = r2(off + abzug);
      }
      if (anzahl) { out.push({ nr, set: { id: s.id, name: s.name, anzahl, off } }); gesamt += Math.round(off * 100); }
    }
    return { out, anteile, namen, gesamt };
  };
  // Teilen sich Sets keine Entwürfe, ist die Reihenfolge egal (ein Lauf); sonst alle Reihenfolgen, die günstigste gewinnt (bei Gleichstand die erste)
  const ueberlapp = kandidaten.some((a, x) => kandidaten.some((b, y) => y > x && a.ids.some((id) => b.ids.includes(id))));
  let best = null;
  for (const reihe of ueberlapp ? reihenfolgen(kandidaten.length) : [kandidaten.map((_, k) => k)]) {
    const v = verteilen(reihe);
    if (!best || v.gesamt > best.gesamt) best = v;
  }
  const out = (best?.out || []).sort((a, b) => a.nr - b.nr).map((x) => x.set);
  return {
    sets: out, anteile: best ? best.anteile : z.map(() => 0),
    namen: best ? best.namen.map((l) => l.sort((a, b) => a.nr - b.nr).map((x) => x.name)) : z.map(() => []),
    summe: r2(out.reduce((t, s) => t + s.off, 0)),
  };
}
/** Bezeichnung einer Set-Rabatt-Zeile (Warenkorb, Kasse, Rechnung, Mails, Admin): „Set-Rabatt „Trio““, ab zwei Stück „… (2×)“ */
export const setRabattText = (s) => `Set-Rabatt „${String(s?.name || '').trim()}“${Number(s?.anzahl) > 1 ? ` (${Number(s.anzahl)}×)` : ''}`;
/**
 * Setpreis eines Sets im Shop (Abschnitt „Sets“): zeilen wie „Set in den Warenkorb“ (gleicher Entwurf zusammengefasst, linePrice) →
 * { einzeln, setpreis, ersparnis } — setpreis = einzeln ohne Set-Rabatt bzw. ohne wirksame Regel; gerechnet mit setRabatte wie der Warenkorb.
 */
export function setPreisVon(set, zeilen) {
  const einzeln = r2((zeilen || []).reduce((t, x) => t + (Number(x?.line) || 0), 0));
  const ids = (set?.eintraege || []).map((e) => (typeof e === 'string' ? e : e?.id));   // Galerie-IDs oder öffentliche Einträge
  const r = setRabatte([{ id: set?.id, name: set?.name, preis: set?.preis, eintraege: ids }], zeilen);
  return { einzeln, setpreis: r2(einzeln - r.summe), ersparnis: r.summe };
}
/**
 * Umsatzsteuer-Hinweis beim Preis (§ 6 Abs. 1 PAngV), aus /api/pricing → shop.kleinunternehmer: Kleinunternehmer „Endpreis, keine
 * USt. nach § 19 UStG“, Regelbesteuerung „inkl. MwSt.“ — '' nur, wenn der Server die Angabe (noch) nicht liefert
 */
export function ustText(p = pricing) {
  if (typeof p?.shop?.kleinunternehmer !== 'boolean') return '';
  return p.shop.kleinunternehmer ? 'Endpreis, keine USt. nach § 19 UStG' : 'inkl. MwSt.';
}

// ---------------------------------------------------------------------------
// Aktionen
// ---------------------------------------------------------------------------
/** Muster-Labels — Spiegel von PATTERNS in geometry.js (geometry.js zieht three mit; die Preislogik bleibt ohne Abhängigkeiten) */
export const MUSTER_LABEL = {
  glatt: 'Glatt', rippen: 'Rippen', wellen: 'Wellen', lamellen: 'Lamellen', zickzack: 'Zickzack',
  querwellen: 'Querwellen', gehaemmert: 'Gehämmert', skelett: 'Voronoi', koralle: 'Fjordwelle',
};
const MUSTER_KEYS = Object.keys(MUSTER_LABEL);
const PRODUKT_LABEL = { alle: 'auf alles', vase: 'auf Vasen', eierbecher: 'auf Eierbecher' };
const PRODUKT_MIT = { vase: 'Vasen', eierbecher: 'Eierbecher' };

/** Muster-Liste einer Aktion: nur bekannte Keys, ohne Duplikate, in Musterreihenfolge (wie sanitizeAktionMuster auf dem
 *  Server); leer = alle Oberflächen (auch wenn alle 9 gewählt sind); ein einzelner String zählt als ein Key */
export function aktionMuster(a) {
  const raw = Array.isArray(a?.muster) ? a.muster.map(String) : (typeof a?.muster === 'string' && a.muster ? [a.muster] : []);
  const out = MUSTER_KEYS.filter((k) => raw.includes(k));
  return out.length >= MUSTER_KEYS.length ? [] : out;
}
/** „Gehämmert“ · „Rippen und Wellen“ · „Rippen, Wellen oder Lamellen“ · ab vier Namen „4 Oberflächen“ */
export function musterListLabel(keys, conj = 'und') {
  const names = aktionMuster({ muster: keys }).map((k) => MUSTER_LABEL[k]);
  if (!names.length) return 'alle Oberflächen';
  if (names.length >= 4) return `${names.length} Oberflächen`;
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} ${conj} ${names[names.length - 1]}`;
}
/**
 * Geltungsbereich einer Aktion in Worten (gleiche Wortwahl wie auf dem Server):
 * „auf alles“ („auf alles außer Lampenschirmen“, solange die bestellbar sind) | „auf Vasen“ | „auf Eierbecher“ | „auf Gehämmert“ | „auf Rippen, Wellen und Lamellen“ |
 * „auf 4 Oberflächen“ | „auf Vasen mit Gehämmert“ | „auf Eierbecher mit Rippen oder Wellen“
 */
export function aktionScopeLabel(a) {
  const prod = a?.produkte && PRODUKT_MIT[a.produkte] ? a.produkte : 'alle';
  const m = aktionMuster(a);
  // „auf alles“ stimmt nicht mehr, sobald es Lampenschirme zu kaufen gibt — sie sind von Aktionen ausgenommen
  if (!m.length) return prod === 'alle' && pricing?.produkte?.lampe === true ? 'auf alles außer Lampenschirmen' : PRODUKT_LABEL[prod];
  return prod === 'alle' ? `auf ${musterListLabel(m, 'und')}` : `auf ${PRODUKT_MIT[prod]} mit ${musterListLabel(m, 'oder')}`;
}

/** Läuft die Aktion zum Zeitpunkt now (ms)? — aktiv-Flag prüft der Server, hier zählen nur Prozent und Zeitraum */
function aktionValid(a, now) {
  if (!a || !(Number(a.prozent) > 0)) return false;
  const ende = Date.parse(a.ende || ''), start = Date.parse(a.start || '');
  if (!Number.isFinite(ende) || ende <= now) return false;
  if (Number.isFinite(start) && start > now) return false;
  return true;
}
/** Geltungsbreite = Zahl der (Produkt, Muster)-Kombinationen — kleiner = enger (Sortierung bei gleichem Prozentsatz) */
function scopeSize(a) { return ((a?.produkte || 'alle') === 'alle' ? 2 : 1) * (aktionMuster(a).length || MUSTER_KEYS.length); }
/** Passt die Aktion zu Produkt + Muster? (fehlendes Muster zählt als „glatt“) — Lampenschirme nehmen an Aktionen nicht teil (wie aktionFuer im Server) */
export function aktionMatches(a, product, pattern) {
  if (product === 'lampe') return false;
  const scope = a?.produkte || 'alle';
  if (scope !== 'alle' && scope !== product) return false;
  const m = aktionMuster(a);
  return !m.length || m.includes(pattern || 'glatt');
}
/** Öffentliche, normalisierte Sicht einer Aktion (gleiche Felder an allen Stellen) */
function normAktion(a) {
  return {
    id: String(a.id ?? ''), name: String(a.name || 'Aktion'), prozent: Math.round(Number(a.prozent)),
    start: a.start, ende: a.ende, produkte: a.produkte || 'alle', muster: aktionMuster(a),
    mengenrabatt: !!a.mengenrabatt, hinweis: String(a.hinweis || ''),
  };
}
/**
 * Alle gerade laufenden Aktionen (nach Server-Uhr), sortiert: höchster Prozentsatz zuerst, bei Gleichstand engerer
 * Geltungsbereich, dann frühere Startzeit. Für eine Konfiguration gilt die erste passende (aktionFor).
 * Ältere Server ohne pricing.aktionen: die eine Aktion aus pricing.aktion.
 */
export function aktionenActive() {
  const list = Array.isArray(pricing?.aktionen) ? pricing.aktionen : (pricing?.aktion ? [pricing.aktion] : []);
  const now = serverTime();
  return list.filter((a) => aktionValid(a, now)).map(normAktion).sort((x, y) =>
    (y.prozent - x.prozent) || (scopeSize(x) - scopeSize(y)) || ((Date.parse(x.start) || 0) - (Date.parse(y.start) || 0)));
}
/** Primäre Aktion (höchster Rabatt) — null, wenn keine läuft; Banner & Countdown zeigen diese */
export function aktionCurrent() { return aktionenActive()[0] || null; }
/** Aktion für Produkt + Muster → { id, name, prozent, start, ende, produkte, muster, mengenrabatt, hinweis } | null */
export function aktionFor(product, pattern) {
  return aktionenActive().find((a) => aktionMatches(a, product, pattern)) || null;
}
/** Restlaufzeit einer Aktion in ms (ohne Argument: die primäre; 0 ohne Aktion) */
export function aktionRemaining(a = aktionCurrent()) {
  return a ? Math.max(0, (Date.parse(a.ende) || 0) - serverTime()) : 0;
}
/** Frühestes Ende aller laufenden Aktionen in ms Restzeit (0 ohne Aktion) — Takt für den Countdown-Timer */
export function aktionNextEnde() {
  const list = aktionenActive();
  return list.length ? Math.min(...list.map((a) => aktionRemaining(a))) : 0;
}
/**
 * Countdown-Text: „endet in 1 Tag 3 Std“, unter 24 h „endet in 3 Std 12 Min“,
 * unter 1 h „endet in 12:34 Min“ (mit Sekunden), unter 1 Min „endet gleich“.
 * kurz = true: Kurzform für enge Stellen (Mobile-Leiste) — „noch 1 Tag 3 Std“ statt „endet in …“.
 */
export function formatRemaining(ms, kurz = false) {
  const t = Math.max(0, Number(ms) || 0);
  const MIN = 60e3, H = 3600e3, D = 86400e3;
  const pre = kurz ? 'noch' : 'endet in';
  if (t < MIN) return 'endet gleich';
  if (t < H) {
    const m = Math.floor(t / MIN), s = Math.floor(t / 1000) % 60;
    return `${pre} ${m}:${String(s).padStart(2, '0')} Min`;
  }
  if (t < D) {
    const h = Math.floor(t / H), m = Math.floor(t / MIN) % 60;
    return `${pre} ${h} Std${m ? ` ${m} Min` : ''}`;
  }
  const d = Math.floor(t / D), h = Math.floor(t / H) % 24;
  // „endet in 5 Tagen“ (Dativ), „noch 5 Tage“ (Kurzform)
  return `${pre} ${d} ${d === 1 ? 'Tag' : kurz ? 'Tage' : 'Tagen'}${h ? ` ${h} Std` : ''}`;
}
export function aktionText(a) { return formatRemaining(aktionRemaining(a)); }
/** Kurzform „noch 1 Tag 3 Std“ (Mobile-Leiste; Stellen mit data-kurz werden von aktion.js damit aufgefrischt) */
export function aktionTextKurz(a) { return formatRemaining(aktionRemaining(a), true); }
/** Callback, wenn eine Aktion abläuft (oder nach dem Nachladen eine neue beginnt) → Preise neu rendern */
export function onAktionEnde(cb) { if (typeof cb === 'function') endeHooks.push(cb); }
export function notifyAktionChange() {
  for (const cb of endeHooks) { try { cb(); } catch (e) { console.warn('Aktion-Callback', e); } }
}
/**
 * Aktion clientseitig beenden: mit id genau diese Aktion entfernen, ohne id alle abgelaufenen;
 * die restlichen laufen weiter (pricing.aktion = neue primäre), alle Preise werden neu gerendert.
 */
export function expireAktion(id) {
  if (pricing) {
    const now = serverTime();
    const gone = (a) => (id ? String(a?.id ?? '') === String(id) : !aktionValid(a, now));
    if (Array.isArray(pricing.aktionen)) pricing.aktionen = pricing.aktionen.filter((a) => !gone(a));
    else if (pricing.aktion && gone(pricing.aktion)) pricing.aktion = null;
    pricing.aktion = aktionenActive()[0] || null;
  }
  notifyAktionChange();
}

/** Größenaufschlag (identische Formel wie auf dem Server) */
export function volumeSurcharge(product, config) { return volumeSurchargeWith(pricing, product, config); }
/**
 * Warum es einen Größenaufschlag gibt (für den Text am Preis, die Rechnung bleibt volumeSurchargeWith): Der Aufschlag hängt am Volumen
 * (Höhe/Normalhöhe × Breite²) — eine 13-cm-Kugel mit 110 % Breite kostet ihn auch. → null (kein Aufschlag), 'hoehe' (höher als die
 * Normalhöhe), 'breite' (breiter als 100 %) oder 'beides'
 */
export function groesseGrund(product, config, pr = pricing) {
  if (!(volumeSurchargeWith(pr, product, config) > 0)) return null;
  const h0 = pr?.normalHeight?.[product] || pricing?.normalHeight?.[product] || 1;
  const hoeher = (Number(config?.height) || h0) > h0, breiter = (Number(config?.width) || 1) > 1;
  return hoeher && breiter ? 'beides' : breiter ? 'breite' : 'hoehe';
}
/** Größenaufschlag mit einem bestimmten Preisstand pr (aktuelle Preise oder Momentaufnahme der Preis-Historie) */
function volumeSurchargeWith(pr, product, config) {
  const vol = pr?.volumen || {};
  const h0 = pr?.normalHeight?.[product] || pricing?.normalHeight?.[product] || 1;
  const h = Number(config?.height) || h0;
  const w = Number(config?.width) || 1;
  const extra = Math.max(0, (h / h0) * w * w - 1);
  if (extra <= 0) return 0;
  const base = pr?.products?.[product]?.single || 0;
  return r2(extra * ((vol.prozent || 0) / 100 * base + (vol.euro || 0)));
}

/**
 * Gravurtext, wie die Druckdatei ihn graviert: ohne Steuer- und Formatzeichen (Cc, Cf, U+2028/2029), das weiche Trennzeichen (U+00AD)
 * als Strich — Spiegel von gravurSichtbar() im Server. Nur unsichtbare Zeichen = keine Gravur.
 */
export const gravurText = (t) => String(t ?? '').replace(/\u00ad/g, '-').replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, '');
/** Gravur-Regel (Spiegel von server.js/geometry.js): Die Geometrie schaltet die Gravur ab,
 * sobald die WIRKSAME Mustertiefe über 2,5 mm (Vase) bzw. 2,0 mm (Eierbecher) liegt — dann darf
 * auch kein Gravur-Aufpreis berechnet werden. Wirksam = Wunschtiefe, begrenzt durch die
 * Musterklemme aus geometry.js (Gehämmert liegt dank seiner eigenen Grenze nie darüber). */
export function gravurAllowed(c, product) {
  const depth = +c?.depth || 0;
  const isVase = (product || c?.product) === 'vase';
  const pattern = c?.pattern;
  if (!pattern || pattern === 'glatt') return true;
  const cap = pattern === 'lamellen' ? (isVase ? 6 : 3)
    : pattern === 'gehaemmert' ? (isVase ? 2.5 : 2.0)
    : pattern === 'skelett' ? (isVase ? 1.8 : 1.0)
    : pattern === 'koralle' ? (isVase ? 6 : 1.0)
    : 1.6;
  return Math.min(depth, cap) <= (isVase ? 2.5 : 2.0) + 1e-9;
}

/** Farbe zu einer Warenkorb-Zeile: erst per ID, sonst per Name ohne Finish-Suffix („Gold · metallic“ / „Gold (metallic)“) */
export function colorByRef(id, name) {
  if (id) { const c = colors.find((x) => x.id === id); if (c) return c; }
  const n = String(name || '').trim();
  if (!n) return null;
  const bare = n.replace(/\s*(·.*|\(.*\))$/, '').trim();
  return colors.find((x) => x.name === n) || colors.find((x) => x.name === bare) || null;
}
/** Aufpreis der Körperfarbe in € (0 wenn unbekannt) */
export function colorSurcharge(id, name) {
  return Math.max(0, Number(colorByRef(id, name)?.aufpreis) || 0);
}
/** Aufpreis eines Musters in € (0 wenn nicht gesetzt) */
export function patternSurcharge(pattern) {
  return Math.max(0, Number(pricing?.muster?.[pattern]) || 0);
}

// ---------------------------------------------------------------------------
// Lieferzeit je Farbe und Farben „auf Anfrage“ (colors[].lieferzeit, colors[].aufAnfrage aus /api/colors bzw. settings.colors) —
// EINE Regel für Konfigurator, Warenkorb, Kasse und Server: server.js nimmt dieselben Funktionen für order.lieferzeit und für die
// Sperre in /api/quote, /api/checkout und /api/paypal/create (farbSperre). Die Funktionen ohne Modulzustand bekommen Farben und
// allgemeine Lieferzeit als Parameter (der Server ruft sie mit settings.colors auf); die Browser-Hilfen darunter nutzen colors/pricing.
//   Lieferzeit einer Position = die der Körperfarbe, bei Farbschrift (Gravur mit Text im Stil „farbe“) die längere von Körper- und
//   Schriftfarbe; eine Farbe ohne eigene Lieferzeit hat die allgemeine (settings.shop.lieferzeit). Lieferzeit der Bestellung = die
//   längste ihrer Positionen — verglichen wird die Obergrenze in Werktagen, bei Gleichstand die Untergrenze.
// ---------------------------------------------------------------------------
/** Höchste Zahl in einer Lieferzeit je Farbe (Werktage) */
export const LIEFERZEIT_MAX_WT = 120;
/**
 * Eingabe „Lieferzeit“ einer Farbe (Admin) → Normalform: „10–14 Werktage“, „7 Werktage“, „1 Werktag“ ('' = leer, also die allgemeine
 * Lieferzeit); null = ungültig. Erlaubt nur Werktage mit Zahlen 1–120, „-“, „—“ oder „bis“ werden zum Halbgeviertstrich, das Wort
 * „Werktage“ darf fehlen. Zuerst gekürzt, dann ein linearer Ausdruck (kein ReDoS).
 */
export function lieferzeitNorm(raw) {
  const s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (s.length > 40) return null;
  const m = /^(\d{1,3}) ?(?:(?:-|–|—|bis) ?(\d{1,3}))? ?(werktage?|wt\.?)?$/i.exec(s);
  if (!m) return null;
  const von = Number(m[1]), bis = m[2] === undefined ? von : Number(m[2]);
  if (!(von >= 1 && bis <= LIEFERZEIT_MAX_WT && von <= bis)) return null;
  return von === bis ? `${von} Werktag${von === 1 ? '' : 'e'}` : `${von}–${bis} Werktage`;
}
/**
 * Spanne einer Lieferzeit in Werktagen { von, bis } — auch für die frei geschriebene allgemeine Lieferzeit („5–8 Werktage“,
 * „2–3 Wochen“ = 10–15, „10 Tage“ ≈ 8 Werktage); ohne Zahl null. Nur zum Vergleichen (welche ist länger), angezeigt wird der Text.
 */
export function lieferzeitSpanne(text) {
  const s = String(text ?? '').slice(0, 80);
  const z = s.match(/\d{1,4}/g);
  if (!z) return null;
  let von = Number(z[0]), bis = Number(z[1] ?? z[0]);
  if (bis < von) [von, bis] = [bis, von];
  const f = /woche/i.test(s) ? 5 : /werktag|arbeitstag/i.test(s) ? 1 : /tag/i.test(s) ? 5 / 7 : 1;
  return { von: Math.ceil(von * f), bis: Math.ceil(bis * f) };
}
/** Die längere von zwei Lieferzeiten (Text): größere Obergrenze, bei Gleichstand größere Untergrenze, sonst a; eine ohne Zahl zählt nur allein */
export function laengereLieferzeit(a, b) {
  const sa = lieferzeitSpanne(a), sb = lieferzeitSpanne(b);
  if (!sb) return a || b;
  if (!sa) return b;
  return sb.bis > sa.bis || (sb.bis === sa.bis && sb.von > sa.von) ? b : a;
}
/** Lieferzeit einer Farbe: eigene (colors[].lieferzeit, Normalform) oder die allgemeine */
export const farbLieferzeit = (farbe, standard) => String(farbe?.lieferzeit || '').trim() || standard;
/**
 * Hat die Position eine Farbschrift (zweites Filament)? Dieselbe Bedingung wie der Farbschrift-Aufpreis (partsWith, priceItem im Server):
 * Gravur mit sichtbaren Zeichen (gravurText), Gravur bei diesem Muster erlaubt (gravurAllowed), Stil „farbe“, Schriftfarbe gesetzt —
 * ohne gedruckte Farbschrift zählt die Schriftfarbe weder für die Lieferzeit noch für die Sperre „auf Anfrage“
 */
export const mitFarbschrift = (item) => {
  const c = item?.config || {};
  return c.textStyle === 'farbe' && typeof c.textColor === 'string' && !!c.textColor && !!gravurText(c.text).trim() && gravurAllowed(c, item?.product);
};
/**
 * Lieferzeit einer Position. farbe(item) → Farbobjekt der Körperfarbe | null, schriftfarbe(id) → Farbobjekt | null,
 * standard = allgemeine Lieferzeit (Text)
 */
export function positionLieferzeit(item, { farbe, schriftfarbe, standard }) {
  let t = farbLieferzeit(farbe(item), standard);
  if (mitFarbschrift(item)) t = laengereLieferzeit(t, farbLieferzeit(schriftfarbe(item.config.textColor), standard));
  return t;
}
/** Lieferzeit der Bestellung = längste Lieferzeit ihrer Positionen → { text, je: [Text je Position], abweichend: Positionen verschieden } */
export function bestellLieferzeit(items, opts) {
  const je = (Array.isArray(items) ? items : []).map((it) => positionLieferzeit(it, opts));
  const text = je.reduce((t, x) => laengereLieferzeit(t, x), je[0] || opts.standard);
  return { text, je, abweichend: new Set(je).size > 1 };
}
/**
 * Farbe einer Position, die es nur auf Anfrage gibt (aktive Farbe mit aufAnfrage: true; Körperfarbe zuerst, dann die Schriftfarbe einer
 * Farbschrift) → { farbe, schrift: true|false } | null. Aus dem Shop genommene Farben (active: false) prüft farbSperre gesondert.
 */
export function anfrageFarbeVon(item, { farbe, schriftfarbe }) {
  const f = farbe(item);
  if (f && f.active !== false && f.aufAnfrage === true) return { farbe: f, schrift: false };
  if (mitFarbschrift(item)) {
    const t = schriftfarbe(item.config.textColor);
    if (t && t.active !== false && t.aufAnfrage === true) return { farbe: t, schrift: true };
  }
  return null;
}
/**
 * Lieferzeit für allgemeine Angaben vor der Farbwahl (data-lieferzeit: Trust-Zeile, „So geht’s“, FAQ, auch im FAQ-JSON-LD des Servers).
 * Hat eine bestellbare Farbe (aktiv, nicht „auf Anfrage“) eine längere eigene Lieferzeit als die allgemeine, steht dort nicht mehr die
 * allgemeine allein: lang „5–8 Werktage, einzelne Farben länger“, kurz (Handy-Kacheln, data-lieferzeit="kurz") die ganze Spanne
 * „5–14 Werktage“. Sonst — und wenn die allgemeine keine Zahl hat — die allgemeine unverändert.
 */
export function lieferzeitAllgemein(farben, standard, { kurz = false } = {}) {
  const s = lieferzeitSpanne(standard);
  if (!s) return standard;
  const bis = Math.max(0, ...(Array.isArray(farben) ? farben : [])
    .filter((f) => f && f.active !== false && f.aufAnfrage !== true && String(f.lieferzeit || '').trim())
    .map((f) => lieferzeitSpanne(f.lieferzeit)?.bis || 0));
  if (bis <= s.bis) return standard;
  return kurz ? `${s.von}–${bis} Werktage` : `${standard}, einzelne Farben länger`;
}
/** Meldung für eine Farbe, die es nur auf Anfrage gibt — Server (400) und Browser (Warenkorb, Listen) mit demselben Wortlaut */
export const anfrageMeldung = ({ farbe, schrift }) =>
  `Die ${schrift ? 'Schriftfarbe' : 'Farbe'} „${farbe?.name || ''}“ gibt es derzeit nur auf Anfrage – bitte frag sie über „Farbe anfragen“ an oder wähle eine andere ${schrift ? 'Schriftfarbe' : 'Farbe'}.`;

// Browser: mit der geladenen Farbliste (/api/colors) und der allgemeinen Lieferzeit (/api/pricing → shop.lieferzeit)
/** Allgemeine Lieferzeit (Fallback wie der Server: „5–8 Werktage“) */
export const lieferzeitStandard = (p = pricing) => String(p?.shop?.lieferzeit || '').trim() || '5–8 Werktage';
const browserFarben = () => ({ farbe: (it) => colorByRef(it?.color, it?.colorName), schriftfarbe: (id) => colorByRef(id, null), standard: lieferzeitStandard() });
/** Lieferzeit einer Warenkorb-Zeile bzw. eines Designs im Konfigurator */
export const itemLieferzeit = (item) => positionLieferzeit(item, browserFarben());
/** Lieferzeit des Warenkorbs (längste Position) → { text, je, abweichend } */
export const warenkorbLieferzeit = (items) => bestellLieferzeit(items, browserFarben());
/** Farbe der Zeile, die es nur auf Anfrage gibt → { farbe, schrift } | null (nur mit geladener Farbliste) */
export const itemAnfrageFarbe = (item) => anfrageFarbeVon(item, browserFarben());

/**
 * Bestandteile des Stückpreises (ohne Aktion) mit einem bestimmten Preisstand pr — aktuelle Preise (unitParts) oder eine
 * Momentaufnahme der Preis-Historie (referenzpreis); farbe = Farbaufpreis in €. null, wenn es das Produkt im Stand nicht gibt.
 */
function partsWith(item, pr, farbe) {
  const p = pr?.products?.[item?.product];
  if (!p) return null;
  const c = item.config || {};
  // Lampenschirm: Preis aus Form, Größe und Oberfläche, dazu nur der Farbaufpreis
  if (item.product === 'lampe') {
    const grund = lampenPreis(c, p);
    return grund === null ? null : { grund, untersetzer: 0, gravur: 0, farbschrift: 0, muster: 0, farbe: eu(farbe), groesse: 0 };
  }
  // Gravur zählt nur mit sichtbaren Zeichen (gravurText, wie gravurSichtbar() im Server)
  const hasText = !!gravurText(c.text).trim() && gravurAllowed(c, item?.product);
  // jeder Bestandteil auf Cent wie im Server (euro()) — sonst rechneten Browser und Server bei Preisen mit 3 Nachkommastellen verschieden
  return {
    grund: eu(p.single),
    untersetzer: item.product === 'eierbecher' && item.saucer ? eu(p.untersetzer) : 0,
    gravur: hasText ? eu(pr.gravur) : 0,
    farbschrift: hasText && c.textStyle === 'farbe' ? eu(pr.farbschrift) : 0,
    muster: eu(pr.muster?.[c.pattern]),
    farbe: eu(farbe),
    groesse: volumeSurchargeWith(pr, item.product, c),
  };
}
/** Summe der Bestandteile (gleiche Reihenfolge wie priceItem() auf dem Server) */
const sumParts = (q) => r2(q.grund + q.untersetzer + q.gravur + q.farbschrift + q.muster + q.farbe + q.groesse);

/**
 * Aufschlüsselung des Stückpreises — gleiche Felder wie priceItem().parts auf dem Server, ergänzt um
 * uvp (Normalpreis: Stückpreis inkl. aller Aufpreise, ohne Aktion — Feldname historisch), unit (Aktionspreis), aktionProzent,
 * aktionBetrag, aktionName, aktionId. Als Streichpreis gilt NICHT uvp, sondern referenzpreis(item).tiefst (§ 11 PAngV).
 * item = { product, saucer, config: { text, textStyle, pattern, depth, height, width }, color, colorName }
 * Die Aktion wird je Zeile über Produkt + Muster (config.pattern, fehlend = glatt) bestimmt.
 */
export function unitParts(item) {
  const zero = { grund: 0, untersetzer: 0, gravur: 0, farbschrift: 0, muster: 0, farbe: 0, groesse: 0, uvp: 0, unit: 0, aktionProzent: 0, aktionBetrag: 0, aktionName: null, aktionId: null };
  const parts = partsWith(item, pricing, colorSurcharge(item?.color, item?.colorName));
  if (!parts) return zero;
  const c = item.config || {};
  // Aktion: uvp = bisheriger Stückpreis, unit = round2(uvp · (1 − p/100)) — Formel wie priceItem() auf dem Server
  const uvp = sumParts(parts);
  const a = aktionFor(item.product, c.pattern);
  const prozent = a ? a.prozent : 0;
  const unit = r2(uvp * (1 - prozent / 100));
  return { ...parts, uvp, unit, aktionProzent: prozent, aktionBetrag: r2(uvp - unit), aktionName: a ? a.name : null, aktionId: a ? a.id : null };
}

// ---------------------------------------------------------------------------
// § 11 PAngV — niedrigster Preis der letzten 30 Tage vor Beginn der Aktion
// ---------------------------------------------------------------------------
const TAG = 864e5;
export const REF_TAGE = 30;
/**
 * Preis-Historie als Liste von Momentaufnahmen { at, pricing, colors, aktionen }, nach at aufsteigend (so liefert sie der
 * Server). Ohne Historie (älterer Server) gilt der aktuelle Stand als einzige Momentaufnahme — laufende Aktionen zählen mit.
 */
function historie() {
  const h = pricing?.preisHistorie;
  if (Array.isArray(h) && h.length) return h;
  return pricing ? [{ at: null, pricing, colors, aktionen: Array.isArray(pricing.aktionen) ? pricing.aktionen : (pricing.aktion ? [pricing.aktion] : []) }] : [];
}
/** Farbaufpreis in einer Momentaufnahme: colors als [{ id, aufpreis }] (Datei, Fallback) oder { id: aufpreis } (kompakt); fehlt = 0 */
function snapFarbe(snap, id) {
  const cs = snap?.colors;
  if (!id || !cs) return 0;
  const v = Array.isArray(cs) ? cs.find((c) => c?.id === id)?.aufpreis : cs[id];
  return Math.max(0, Number(v) || 0);
}
/**
 * Abschnitte der Historie, die das Fenster [von, bis) schneiden: je Momentaufnahme { e, von, bis } (Gültigkeit von at bis
 * zum nächsten at, auf das Fenster zugeschnitten); die erste gilt auch für die Zeit davor.
 */
function abschnitte(von, bis) {
  const h = historie(), out = [];
  h.forEach((e, i) => {
    const t0 = i === 0 ? -Infinity : Date.parse(e.at);
    const t1 = i + 1 < h.length ? Date.parse(h[i + 1].at) : Infinity;
    const v = Math.max(Number.isNaN(t0) ? -Infinity : t0, von), b = Math.min(Number.isNaN(t1) ? Infinity : t1, bis);
    if (v < b) out.push({ e, von: v, bis: b });
  });
  return out;
}
/** Lief die Aktion x (laut Momentaufnahme) irgendwann in [von, bis)? */
const liefIn = (x, von, bis) => Number(x?.prozent) > 0 && Date.parse(x.start) < bis && Date.parse(x.ende) > von;
/**
 * Niedrigster Stückpreis des Items im Fenster [start − 30 Tage, start) der Aktion a: je Abschnitt der Preis ohne Aktion und
 * mit jeder dort geltenden, zum Item passenden Aktion (gleiche Rechnung wie unitParts, Preise der Momentaufnahme) → Minimum.
 * null, wenn es im Fenster keinen Preis gab.
 */
function tiefstpreis(item, a) {
  const start = Date.parse(a?.start);
  if (!Number.isFinite(start)) return null;
  const cid = colorByRef(item?.color, item?.colorName)?.id || (typeof item?.color === 'string' ? item.color : '');
  const pattern = item?.config?.pattern;
  let min = Infinity;
  for (const { e, von, bis } of abschnitte(start - REF_TAGE * TAG, start)) {
    const parts = partsWith(item, e.pricing, snapFarbe(e, cid));
    if (!parts) continue;
    const base = sumParts(parts);
    min = Math.min(min, base);
    for (const x of Array.isArray(e.aktionen) ? e.aktionen : []) {
      if (liefIn(x, von, bis) && aktionMatches(x, item.product, pattern)) min = Math.min(min, r2(base * (1 - Math.round(Number(x.prozent)) / 100)));
    }
  }
  return Number.isFinite(min) ? min : null;
}
/**
 * Niedrigster ZEILENpreis für qty Stück im Fenster [start − 30 Tage, start) der Aktion a (Streichpreis im Warenkorb): wie
 * tiefstpreis(), aber je Abschnitt mit der damals geltenden Mengenstaffel (Momentaufnahme: pricing.products[p].discounts) —
 * ohne Aktion base·qty·(1 − Staffel), mit einer damals laufenden Aktion u·qty·(1 − Staffel), die Staffel nur, wenn diese Aktion
 * „Mengenrabatt zusätzlich“ hatte (fehlt die Angabe, zählt der niedrigere Preis mit Staffel). Sonst würde der Warenkorb bei
 * 2 Stück die Zeile ohne den Mengenrabatt vergleichen, der vor der Aktion galt, und eine zu hohe Ersparnis nennen.
 * Momentaufnahmen ohne Staffel (vor dieser Erweiterung) → null, sobald eine Staffel greifen könnte: den damaligen Zeilenpreis
 * kennen wir nicht, also lieber kein Zeilen-Streichpreis als ein zu hoher.
 */
function tiefstZeile(item, a, qty) {
  const start = Date.parse(a?.start);
  if (!Number.isFinite(start)) return null;
  const cid = colorByRef(item?.color, item?.colorName)?.id || (typeof item?.color === 'string' ? item.color : '');
  const pattern = item?.config?.pattern;
  let min = Infinity;
  for (const { e, von, bis } of abschnitte(start - REF_TAGE * TAG, start)) {
    const parts = partsWith(item, e.pricing, snapFarbe(e, cid));
    if (!parts) continue;
    const tiers = e.pricing?.products?.[item.product]?.discounts;
    if (!Array.isArray(tiers) && (qty > 1 || discountFor(item.product, qty) > 0)) return null;
    const offD = offAus(tiers, qty);
    const base = sumParts(parts);
    min = Math.min(min, r2(base * qty * (1 - offD / 100)));
    for (const x of Array.isArray(e.aktionen) ? e.aktionen : []) {
      if (!liefIn(x, von, bis) || !aktionMatches(x, item.product, pattern)) continue;
      const u = r2(base * (1 - Math.round(Number(x.prozent)) / 100));
      min = Math.min(min, r2(u * qty * (1 - (x.mengenrabatt === false ? 0 : offD) / 100)));
    }
  }
  return Number.isFinite(min) ? min : null;
}
/**
 * Bezugspreis für die Preisangabe während einer Aktion (§ 11 PAngV): { tiefst, prozent } | null.
 * tiefst = niedrigster Stückpreis der letzten 30 Tage vor Beginn der Aktion (Streichpreis), prozent = round((1 − unit/tiefst)·100)
 * (Badge). null ohne Aktion, ohne Bezugspreis oder wenn der Aktionspreis nicht darunter liegt (unit ≥ tiefst − 0,004 bzw.
 * weniger als 1 %) — dann nur den aktuellen Preis zeigen, ohne Streichpreis/Badge (die Aktion wirkt trotzdem).
 */
export function referenzpreis(item) {
  const q = unitParts(item);
  if (!(q.aktionProzent > 0)) return null;
  const a = aktionFor(item.product, item.config?.pattern);
  const tiefst = a ? tiefstpreis(item, a) : null;
  if (tiefst == null || q.unit >= tiefst - 0.004) return null;
  const prozent = Math.round((1 - q.unit / tiefst) * 100);
  return prozent >= 1 ? { tiefst, prozent } : null;
}
/**
 * „ab“-Preis = günstigster tatsächlich bestellbarer Stückpreis eines Produkts, mit pattern nur dieses Musters (Startseite: „Vasen ab …“,
 * „Hammerschlag ab …“): Normalgröße oder kleiner (kein Größenaufschlag — kleiner wird es nicht billiger), bestellbare Farbe mit dem
 * niedrigsten Aufpreis (nicht „auf Anfrage“; /api/colors liefert nur Farben im Shop), ohne Gravur und Untersetzer, mit dem Muster-Aufpreis
 * und der Aktion, die der Shop für genau diese Zeile rechnet (unitPrice). Ohne pattern das Minimum über alle Muster — eine Aktion nur auf
 * einem Muster kann es senken. → { unit, item, ref } | null (ohne Preise): item = günstigste Konfiguration; ref = Bezugspreis nach § 11 PAngV
 * ({ tiefst, prozent } wie referenzpreis) oder null — tiefst ist der niedrigste Preis IRGENDEINER Variante dieses „ab“ (alle Muster bzw.
 * alle Farben) im 30-Tage-Fenster vor der geltenden Aktion, nie nur der der heute günstigsten (sonst wäre der Streichpreis zu hoch).
 */
export function abPreis(product, pattern) {
  if (!pricing?.products?.[product]) return null;
  const farben = colors.filter((c) => c && c.id && c.active !== false && c.aufAnfrage !== true).map((c) => c.id);
  const ids = farben.length ? farben : [null];   // Farben noch nicht geladen: ohne Farbaufpreis (wie unitPrice bei unbekannter Farbe)
  const keys = pattern ? [pattern] : MUSTER_KEYS;
  const varianten = keys.flatMap((k) => ids.map((id) => ({ product, saucer: false, config: { pattern: k }, color: id })));
  let best = null;
  for (const item of varianten) { const unit = unitPrice(item); if (!best || unit < best.unit - 0.004) best = { unit, item }; }
  let ref = null;
  const a = unitParts(best.item).aktionProzent > 0 ? aktionFor(product, best.item.config.pattern) : null;
  if (a) {
    let tiefst = null;
    for (const item of varianten) { const t = tiefstpreis(item, a); if (t != null && (tiefst == null || t < tiefst)) tiefst = t; }
    if (tiefst != null && best.unit < tiefst - 0.004) {
      const prozent = Math.round((1 - best.unit / tiefst) * 100);
      if (prozent >= 1) ref = { tiefst, prozent };
    }
  }
  return { unit: best.unit, item: best.item, ref };
}
/** Wortlaut der Kennzeichnung: „Niedrigster Preis der letzten 30 Tage: 24,90 €“ (title/aria-label und kleine Zeilen) */
export function referenzText(tiefst) { return `Niedrigster Preis der letzten ${REF_TAGE} Tage: ${fmt(tiefst)}`; }
/** Kennzeichnung des Zeilen-Streichpreises: „Niedrigster Preis der letzten 30 Tage für 2 Stück: 47,52 €“ (1 Stück wie referenzText) */
export function referenzTextZeile(lineRef, qty) {
  return qty > 1 ? `Niedrigster Preis der letzten ${REF_TAGE} Tage für ${qty} Stück: ${fmt(lineRef)}` : referenzText(lineRef);
}
/** Produkte im Geltungsbereich, die der Shop gerade anbietet (Eierbecher nur mit Schalter) */
function scopeProdukte(a) {
  const list = (a?.produkte || 'alle') === 'alle' ? ['vase', 'eierbecher'] : [a.produkte];
  return list.filter((p) => pricing?.products?.[p] && pricing?.produkte?.[p] !== false);
}
/** Überschneiden sich die Geltungsbereiche zweier Aktionen (gemeinsames Produkt UND gemeinsame Oberfläche)? */
function scopeOverlap(a, b) {
  const pa = a?.produkte || 'alle', pb = b?.produkte || 'alle';
  if (pa !== 'alle' && pb !== 'alle' && pa !== pb) return false;
  const ma = aktionMuster(a), mb = aktionMuster(b);
  return !ma.length || !mb.length || ma.some((k) => mb.includes(k));
}
/**
 * Preisstand einer Momentaufnahme im Geltungsbereich (Produkte prods, Oberflächen keys) gegenüber heute:
 * −1 = irgendein Grundpreis/Aufpreis war niedriger, 0 = alles gleich, 1 = nichts niedriger, aber etwas höher.
 */
function standVergleich(e, prods, keys) {
  const sp = e.pricing || {}, cur = pricing || {};
  let billiger = false, hoeher = false;
  const cmp = (alt, neu) => {
    const x = Number(alt) || 0, y = Number(neu) || 0;
    if (x < y - 0.004) billiger = true; else if (x > y + 0.004) hoeher = true;
  };
  for (const p of prods) {
    if (!sp.products?.[p]) { billiger = true; continue; }   // Produkt fehlt im Stand → kein Bezugspreis, lieber keine Prozentzahl
    cmp(sp.products[p].single, cur.products[p].single);
    if (p === 'eierbecher') cmp(sp.products[p].untersetzer, cur.products[p].untersetzer);
  }
  cmp(sp.gravur, cur.gravur); cmp(sp.farbschrift, cur.farbschrift);
  for (const k of keys) cmp(sp.muster?.[k], cur.muster?.[k]);
  cmp(sp.volumen?.prozent, cur.volumen?.prozent); cmp(sp.volumen?.euro, cur.volumen?.euro);
  for (const c of colors) cmp(snapFarbe(e, c.id), c.aufpreis);
  return billiger ? -1 : hoeher ? 1 : 0;
}
/**
 * Darf die Prozentzahl der Aktion („−15 %“) im Banner, in der Aktionsleiste und an Badges stehen? Nur, wenn sie für den ganzen
 * Geltungsbereich gegenüber dem 30-Tage-Tiefstpreis stimmt: im Fenster [start − 30 Tage, start) laut Historie keine andere
 * Aktion mit überschneidendem Geltungsbereich, kein niedrigerer Grund- oder Aufpreis — und mindestens ein Abschnitt mit genau
 * den heutigen Preisen (sonst läge der Tiefstpreis höher und die Prozentzahl stimmte ebenfalls nicht). Sonst: Banner ohne Zahl.
 */
export function aktionProzentGueltig(a) {
  const start = Date.parse(a?.start);
  if (!pricing || !Number.isFinite(start) || !(Number(a?.prozent) > 0)) return false;
  const prods = scopeProdukte(a);
  const keys = aktionMuster(a).length ? aktionMuster(a) : MUSTER_KEYS;
  let gleich = false;
  for (const { e, von, bis } of abschnitte(start - REF_TAGE * TAG, start)) {
    if ((Array.isArray(e.aktionen) ? e.aktionen : []).some((x) => liefIn(x, von, bis) && scopeOverlap(a, x))) return false;
    const v = standVergleich(e, prods, keys);
    if (v < 0) return false;
    if (v === 0) gleich = true;
  }
  return gleich;
}

/** Stückpreis ohne Aktion (Normalpreis, inkl. aller Aufpreise) — kein Streichpreis, siehe referenzpreis() */
export function unitUvp(item) { return unitParts(item).uvp; }
/** Stückpreis — während einer Aktion der reduzierte Preis */
export function unitPrice(item) { return unitParts(item).unit; }
/**
 * Zeilenpreis: off = Mengenrabatt (entfällt, wenn die geltende Aktion kein „Mengenrabatt zusätzlich“ hat),
 * line = round2(unit · qty · (1 − off/100)); lineUvp = dieselbe Zeile ohne Aktion, aber mit dem Mengenrabatt, der ohne die
 * Aktion gälte (Normalpreis der Zeile). Mit einer Aktion zahlt niemand mehr als ohne: ist lineUvp nicht teurer als der
 * Aktionspreis der Zeile (z. B. 3 Stück bei −10 % ohne Mengenrabatt), gilt lineUvp und für die Zeile keine Aktion
 * (aktionProzent 0, unit = uvp, off = Staffel) — wie priceItem() auf dem Server. ersparnis = lineUvp − line (> 0 nur mit Aktion;
 * wie order.aktionen[].ersparnis auf dem Server, dort je Aktion summiert).
 * ref = referenzpreis(item) | null (Stückpreis-Bezug); lineRef = niedrigster Zeilenpreis der letzten 30 Tage für genau diese
 * Menge (tiefstZeile, mit der damaligen Staffel) — Streichpreis im Warenkorb, null ohne ref, ohne bekannte Staffel oder wenn die
 * Zeile nicht günstiger ist; refProzent = round((1 − line/lineRef)·100) (Badge der Zeile), ersparnisRef = lineRef − line
 * (Ersparnis gegenüber dem Tiefstpreis — so darf der Shop sie nennen).
 */
export function linePrice(item) {
  const q = unitParts(item);
  const qty = Math.max(1, Math.min(50, Math.round(Number(item?.qty) || 1)));
  let a = q.aktionProzent > 0 ? aktionFor(item.product, item.config?.pattern) : null;
  const staffel = discountFor(item.product, qty);
  const lineUvp = r2((q.uvp * qty) * (1 - staffel / 100));
  let unit = q.unit, off = a && !a.mengenrabatt ? 0 : staffel;
  let line = r2((unit * qty) * (1 - off / 100));
  if (a && !(line < lineUvp - 0.004)) { a = null; unit = q.uvp; off = staffel; line = lineUvp; }
  const lineFull = r2(unit * qty);
  const ref = a ? referenzpreis(item) : null;
  let lineRef = ref ? tiefstZeile(item, a, qty) : null;
  let refProzent = lineRef != null && lineRef > 0 ? Math.round((1 - line / lineRef) * 100) : 0;
  if (lineRef != null && (line >= lineRef - 0.004 || refProzent < 1)) { lineRef = null; refProzent = 0; }
  return {
    off, line, lineFull, lineUvp, unit, uvp: q.uvp,
    aktionProzent: a ? q.aktionProzent : 0, aktionBetrag: a ? q.aktionBetrag : 0, aktionName: a ? q.aktionName : null, aktionId: a ? q.aktionId : null,
    ersparnis: a ? Math.max(0, r2(lineUvp - line)) : 0,
    ref, lineRef, refProzent, ersparnisRef: lineRef != null ? Math.max(0, r2(lineRef - line)) : 0,
  };
}
