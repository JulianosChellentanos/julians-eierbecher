// formsam Studio — Bereich „📈 Financial Deep Dive“ (nur Inhaber) und Schalter „nicht in der Auswertung“ im Bestell-Drawer.
// Klassisches Skript nach admin.js: nutzt dessen api(), toast(), esc(), money(), fmtDur(), shortId(), KEY(), DATA, PANE, CUR, openOrder(),
// applyOrder(), renderDrawer(), istInhaber(), $/$$ (gemeinsamer globaler Bereich).
// Daten: GET /api/admin/finanzen?zeitraum=heute|woche|monat|ytd|vorjahr|gesamt bzw. ?von=…&bis=… → Auswertung aus lib/finanzen.js
// (Positionen, P&L je Tag/Woche/Monat/Jahr, YTD mit Vorjahr, Kennzahlen, offene und ausgenommene Bestellungen, Kostensätze). Gerechnet
// wird nur dort — hier wird angezeigt, sortiert, gesucht und die Fußzeile der gefilterten Positionen in ganzen Cent summiert.
// CSV: GET /api/admin/finanzen.csv (gleicher Zeitraum, gleiche Suche). Speichern: POST …/einstellungen (Kostensätze; stand = gespeichertAt
// der geladenen Sätze, inzwischen anderswo gespeichert → 409) · POST …/auswertung { orderId, aus } (order.finanzenAus, Drawer und Liste).
'use strict';

const FIN_ZEITRAEUME = [['heute', 'Heute'], ['woche', 'Diese Woche'], ['monat', 'Dieser Monat'], ['ytd', 'YTD'], ['vorjahr', 'Vorjahr'], ['gesamt', 'Gesamt'], ['eigen', 'Eigener Zeitraum']];
const FIN_ARTEN = [['tag', 'Tag'], ['woche', 'Woche'], ['monat', 'Monat'], ['jahr', 'Jahr'], ['ytd', 'YTD']];
const FIN_SPALTEN_MAX = { tag: 31, woche: 26, monat: 24, jahr: 50 };   // P&L-Tabelle: so viele Zeiträume (neueste zuerst) neben der Summe
// Diagramm: Umsatz (Terrakotta der Marke) und Gewinn (Blau) — geprüft mit dem Palettenprüfer (Helligkeit, Farbigkeit, Farbsehschwäche,
// Kontrast auf der Kartenfläche #fbf8f2); Werte stehen zusätzlich in der Tabelle darunter und im Tooltip
const FIN_FARBE = { umsatz: '#c86f4a', gewinn: '#2b6cb0' };
const FIN_SCHRITT = 200;   // Positionen je „Weitere zeigen“

let FIN = null;            // letzte Antwort von /api/admin/finanzen
let FIN_ERR = '';
let FIN_GEN = 0;           // zählt je Anfrage hoch — eine überholte Antwort wird verworfen
let FIN_ZR = 'ytd', FIN_VON = '', FIN_BIS = '';   // Zeitraum: Vorgabe oder 'eigen' mit von/bis
let FIN_ART = 'monat';     // P&L: tag | woche | monat | jahr | ytd
let FIN_Q = '';            // Suche (Design-Code, Bestellnummer)
let FIN_SORT = { key: 'datum', dir: -1 };
let FIN_ALLE = false;      // alle Spalten (Aufschlüsselung) statt kompakt
let FIN_MAX = FIN_SCHRITT;
let FIN_KOSTEN_ENTWURF = null;   // getippte, noch nicht gespeicherte Kostensätze { key: Text } — bleiben beim Neuzeichnen stehen
let FIN_FUER = '';         // für wen FIN geladen ist (Benutzer-ID|Rolle) — Abmelden bzw. anderer Benutzer im selben Tab: vergessen
const finWer = () => (typeof ICH !== 'undefined' && ICH ? `${ICH.id}|${ICH.rolle}` : '');
try {
  const m = JSON.parse(sessionStorage.getItem('formsam-finanzen') || 'null');
  if (m && typeof m === 'object') {
    if (FIN_ZEITRAEUME.some(([k]) => k === m.zr)) FIN_ZR = m.zr;
    if (FIN_ARTEN.some(([k]) => k === m.art)) FIN_ART = m.art;
    if (typeof m.von === 'string') FIN_VON = m.von.slice(0, 10);
    if (typeof m.bis === 'string') FIN_BIS = m.bis.slice(0, 10);
    FIN_ALLE = m.alle === true;
  }
} catch { /* Speicher gesperrt */ }
const finMerken = () => { try { sessionStorage.setItem('formsam-finanzen', JSON.stringify({ zr: FIN_ZR, art: FIN_ART, von: FIN_VON, bis: FIN_BIS, alle: FIN_ALLE })); } catch { /* Speicher gesperrt */ } };

// ---------------------------------------------------------------------------
// Formatierung
// ---------------------------------------------------------------------------
const finTag = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : '');
const finUhrFmt = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });
const finUhr = (iso) => { const t = new Date(iso); return Number.isFinite(t.getTime()) ? `${finUhrFmt.format(t)} Uhr` : ''; };
/** Zeitraum kurz: „02.12.2026“ bzw. „01.01.–02.12.2026“ */
const finZr = (von, bis) => (!von || !bis ? '' : von === bis ? finTag(von) : `${von.slice(0, 4) === bis.slice(0, 4) ? finTag(von).slice(0, 6) : finTag(von)}–${finTag(bis)}`);
const finPct = (m) => (m === null || m === undefined || !Number.isFinite(m) ? '—' : `${(m * 100).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`);
/** Abzug in der P&L: „−1,20 €“, 0 = „—“ */
const finMinus = (v) => (v > 0 ? `−${money(v)}` : v < 0 ? `+${money(-v)}` : '—');
const finPlus = (v) => (v ? money(v) : '—');
const finVz = (v) => `<span class="${v < 0 ? 'neg' : ''}">${money(v)}</span>`;
const finCt = (v) => Math.round((Number(v) || 0) * 100);
/** Suchtext wie der Server (finanzSuche): groß, ohne Leerzeichen und Bindestriche */
const finSuche = (v) => String(v ?? '').toUpperCase().replace(/[\s-]+/g, '');

// ---------------------------------------------------------------------------
// Laden
// ---------------------------------------------------------------------------
/** Auswertung für den gewählten Zeitraum laden (Bereich öffnen, Zeitraum wechseln, nach Bestelländerungen) — leise = ohne Fehler-Toast */
function finLaden(leise = false) {
  if (typeof istInhaber === 'function' && !istInhaber()) return Promise.resolve();
  if (FIN && FIN_FUER !== finWer()) finVergessen();
  const gen = ++FIN_GEN;
  FIN_FUER = finWer();
  $('#fin-inhalt')?.classList.add('fin-laedt');   // bisherige Ansicht bleibt stehen (gedimmt), kein Springen
  const qs = FIN_ZR === 'eigen' ? new URLSearchParams({ ...(FIN_VON ? { von: FIN_VON } : {}), ...(FIN_BIS ? { bis: FIN_BIS } : {}) }) : new URLSearchParams({ zeitraum: FIN_ZR });
  return (async () => {
    let r;
    try { r = await api(`/api/admin/finanzen?${qs}`); } catch (e) {
      if (e?.message === 'auth' || e?.message === 'gebremst') return;
      r = { ok: false, error: e?.message || 'Laden fehlgeschlagen' };
    }
    if (gen !== FIN_GEN) return;
    if (r.ok) { FIN = r; FIN_ERR = ''; } else { FIN_ERR = r.error || 'Laden fehlgeschlagen'; if (!leise) toast(`❌ ${FIN_ERR}`, 'err', 6000); }
    finZeigen();
  })().finally(() => { if (gen === FIN_GEN) $('#fin-inhalt')?.classList.remove('fin-laedt'); });
}

/** Stand vergessen (abgemeldet, anderer Benutzer): Umsätze und Kostensätze des Inhabers bleiben nicht im Tab (auch nicht im verborgenen Bereich) */
function finVergessen() {
  FIN = null; FIN_ERR = ''; FIN_FUER = ''; FIN_GEN++; FIN_KOSTEN_ENTWURF = null; FIN_Q = '';
  if (typeof lampenSaetzeVergessen === 'function') lampenSaetzeVergessen();   // Karte „Lampenschirme – Verkaufspreise“ (admin.js)
  for (const id of ['fin-hinweis', 'fin-kpis', 'fin-pnl-karte', 'fin-zeilen-karte', 'fin-offen-karte', 'fin-aus-karte', 'fin-kosten-karte']) { const el = document.getElementById(id); if (el) el.innerHTML = ''; }
}
document.addEventListener('DOMContentLoaded', () => {
  const app = $('#app');
  if (app) {
    new MutationObserver(() => {
      if (app.hidden) { if (typeof ABGEMELDET !== 'undefined' && ABGEMELDET) finVergessen(); return; }
      if (FIN && FIN_FUER !== finWer()) finVergessen();
    }).observe(app, { attributes: true, attributeFilter: ['hidden'] });
  }
});

// ---------------------------------------------------------------------------
// Anzeige
// ---------------------------------------------------------------------------
function finZeigen() {
  finFilter();
  if (!FIN) {
    $('#fin-pnl-karte').innerHTML = FIN_ERR ? `<p class="empty">❌ ${esc(FIN_ERR)} <button class="link" data-fin-neu>Noch einmal laden</button></p>` : '<p class="empty">Lade …</p>';
    return;
  }
  finHinweise();
  finKpis();
  finPnl();
  finZeilenKarte();
  finOffen();
  finAus();
  finKosten();
}

function finHinweise() {
  const e = FIN.einstellungen || {};
  const teile = [];
  if (!e.gespeichertAt) {
    teile.push(`<div class="hint" style="margin-bottom:14px">⚠️ Die Kostensätze sind noch <b>Standard-Schätzwerte</b> – bis du deine echten Kosten einträgst, ist der Gewinn nur grob geschätzt. <button class="link" data-fin-zu-kosten>Zu den Kostensätzen</button></div>`);
  }
  if ((FIN.hinweise || []).length) {
    teile.push(`<details class="hint info" style="margin-bottom:14px"><summary>ℹ️ ${FIN.hinweise.length === 1 ? 'Ein Hinweis' : `${FIN.hinweise.length} Hinweise`} zur Auswertung</summary><ul class="fin-notiz">${FIN.hinweise.map((h) => `<li>${esc(h)}</li>`).join('')}</ul></details>`);
  }
  $('#fin-hinweis').innerHTML = teile.join('');
}

function finKpis() {
  const fixAn = (FIN.einstellungen?.fixkostenMonat || 0) > 0;
  const karte = (k) => `<div class="fin-kpi">
    <div class="k-l"><span>${esc(k.label)}</span></div><div class="k-d">${esc(finZr(k.von, k.bis))}</div>
    <div class="k-u${k.umsatz < 0 ? ' neg' : ''}">${money(k.umsatz)}<small>Umsatz nach Erstattungen</small></div>
    <div class="k-g"><span class="${k.gewinn < 0 ? 'neg' : ''}">Gewinn <b>${money(k.gewinn)}</b></span><span>Marge <b>${finPct(k.marge)}</b></span><span>${k.bestellungen} ${k.bestellungen === 1 ? 'Bestellung' : 'Bestellungen'}</span></div>
    ${fixAn && k.ergebnis !== undefined ? `<div class="k-v">nach Fixkosten: <b class="${k.ergebnis < 0 ? 'neg' : ''}">${money(k.ergebnis)}</b></div>` : ''}
    ${k.vorjahr ? `<div class="k-v">Vorjahr bis ${esc(finTag(k.vorjahr.bis).slice(0, 6))}: ${money(k.vorjahr.umsatz)} · Gewinn ${money(k.vorjahr.gewinn)}</div>` : ''}
  </div>`;
  const k = FIN.kpi;
  $('#fin-kpis').innerHTML = [k.heute, k.woche, k.monat, k.ytd].map(karte).join('');
}

/** Filterzeile (Zeitraum) — einmal aufbauen, danach nur Zustand setzen (das Datumsfeld behält beim Tippen den Fokus) */
function finFilter() {
  const box = $('#fin-filter');
  if (!box.firstElementChild) {
    box.innerHTML = `<div class="chips">${FIN_ZEITRAEUME.map(([k, l]) => `<button class="chip" data-fin-zr="${k}">${l}</button>`).join('')}</div>
      <span class="fin-eigen" id="fin-eigen"><label class="inline" style="gap:6px">von <input type="date" id="fin-von" aria-label="von"></label><label class="inline" style="gap:6px">bis <input type="date" id="fin-bis" aria-label="bis"></label><button class="mini" data-fin-eigen>Anzeigen</button></span>
      <span class="fin-zr" id="fin-zr"></span>`;
    $('#fin-von').value = FIN_VON; $('#fin-bis').value = FIN_BIS;
  }
  $$('[data-fin-zr]', box).forEach((b) => { const on = b.dataset.finZr === FIN_ZR; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  $('#fin-eigen').hidden = FIN_ZR !== 'eigen';
  const z = FIN?.zeitraum;
  $('#fin-zr').textContent = z ? `Zeitraum: ${FIN_ZR === 'gesamt' ? 'alles bis ' + finTag(z.bis) : finZr(z.von, z.bis)}` : '';
}

// --- Konsolidierte P&L (Zeilen = Posten, Spalten = Zeitraum gesamt + Zeiträume, neueste zuerst)
// t = Erklärung: am Rechner als Tooltip, für alle (auch Handy/Tablet ohne Hover) sichtbar unter „Alle Posten erklärt“
const FIN_PNL = [
  { l: 'Bestellungen', t: 'Bezahlte, nicht stornierte Bestellungen mit Bestelldatum im Zeitraum', w: (p) => String(p.bestellungen) },
  { l: 'Stück', t: 'Verkaufte Stück (Summe der Mengen)', w: (p) => String(p.stueck) },
  { l: 'Listenumsatz', t: 'Normalpreis × Menge – was die Ware ohne jeden Rabatt gekostet hätte', w: (p) => money(p.listenumsatz), cls: 'zw' },
  { l: 'Aktion', t: 'Preisnachlass laufender Aktionen (Normalpreis − Aktionspreis)', w: (p) => finMinus(p.rabatte.aktion), cls: 'sub' },
  { l: 'Mengenrabatt', t: 'Rabatt ab mehreren Stück einer Position', w: (p) => finMinus(p.rabatte.menge), cls: 'sub' },
  { l: 'Set-Rabatt', t: 'Preisvorteil der Sets von der Startseite', w: (p) => finMinus(p.rabatte.set), cls: 'sub' },
  { l: 'Gutscheine', t: 'Rabatt-Gutscheine (ein Guthaben aus einer Gutschrift ist eine Zahlung, kein Rabatt)', w: (p) => finMinus(p.rabatte.gutschein), cls: 'sub' },
  { l: 'Empfehlungscodes', t: 'Rabatt über einen Partner-/Empfehlungscode', w: (p) => finMinus(p.rabatte.empfehlung), cls: 'sub' },
  { l: 'Rabatte gesamt', t: 'Summe aller Rabatte darüber', w: (p) => finMinus(p.rabatte.summe) },
  { l: 'Warenumsatz', t: 'Listenumsatz − Rabatte: die Verkaufspreise der Ware', w: (p) => money(p.warenumsatz), cls: 'zw' },
  { l: 'Versanderlöse', t: 'Was die Kundschaft für den Versand gezahlt hat', w: (p) => finPlus(p.versanderloese), cls: 'sub' },
  { l: 'Gesamtumsatz', t: 'Warenumsatz + Versanderlöse = Summe der Rechnungen (bei Umsatzsteuer netto)', w: (p) => money(p.gesamtumsatz), cls: 'zw' },
  { l: 'Erstattungen', t: 'Erledigte Gutschriften/Erstattungen (Reklamation, kein Nachdruck) – zählen zum Bestelldatum', w: (p) => finMinus(p.erstattungen), cls: 'sub' },
  { l: 'Umsatz nach Erstattungen', t: 'Gesamtumsatz − Erstattungen: das Geld, das bleibt – der „Umsatz“ der Kennzahlen oben und der Positionen', w: (p) => money(p.umsatz), cls: 'zw' },
  { l: 'Material', t: 'Filament: Gramm × €/kg (Schätzung)', w: (p) => finMinus(p.material), cls: 'sub' },
  { l: 'Druck', t: 'Druckzeit × €/Stunde (Strom + Verschleiß, Schätzung)', w: (p) => finMinus(p.druck), cls: 'sub' },
  { l: 'Arbeit & Gravur', t: 'Arbeit je Stück und Gravur-Aufwand je Stück mit Gravur', w: (p) => finMinus(p.arbeit), cls: 'sub' },
  { l: 'Verpackung', t: 'Verpackung je Bestellung', w: (p) => finMinus(p.verpackung), cls: 'sub' },
  { l: 'Versandkosten', t: 'Was der Versand dich je Bestellung kostet (Porto)', w: (p) => finMinus(p.versandkosten), cls: 'sub' },
  { l: 'Zahlungsgebühren', t: 'PayPal-Gebühr bzw. Kosten einer Überweisung', w: (p) => finMinus(p.zahlung), cls: 'sub' },
  { l: 'Provisionen', t: 'Empfehlungsprogramm (wirksam: entfällt bei Storno, anteilig weniger bei Teilgutschrift)', w: (p) => finMinus(p.provision), cls: 'sub' },
  { l: 'Kosten gesamt', t: 'Summe der Kosten darüber', w: (p) => finMinus(p.kosten) },
  { l: 'Gewinn (Deckungsbeitrag)', t: 'Umsatz nach Erstattungen − Kosten: was nach den Kosten der Bestellungen übrig bleibt, vor Steuern und vor Fixkosten', w: (p) => finVz(p.gewinn), cls: 'gewinn' },
  { l: 'Marge', t: 'Gewinn ÷ Umsatz nach Erstattungen (in der Positions-Tabelle genauso)', w: (p) => finPct(p.marge), cls: 'marge' },
];
const FIN_PNL_FIX = [
  { l: 'Fixkosten (anteilig)', t: 'Fixkosten je Monat (Server, Software …), angebrochene Monate nach Tagen bis heute (nur Monat, Jahr, YTD und Zeitraum)', w: (p) => (p.fixkosten === undefined ? '<span class="muted">·</span>' : finMinus(p.fixkosten)), cls: 'sub' },
  { l: 'Ergebnis nach Fixkosten', t: 'Gewinn − Fixkosten', w: (p) => (p.ergebnis === undefined ? '<span class="muted">·</span>' : finVz(p.ergebnis)), cls: 'gewinn' },
];
/** Erklärungen als aufklappbare Liste (für Touch-Geräte ohne Tooltip) */
const finErklaert = (titel, liste) => `<details class="fin-erkl"><summary>${esc(titel)}</summary><dl>${liste.filter((x) => x.t).map((x) => `<dt>${esc(x.l)}</dt><dd>${esc(x.t)}</dd>`).join('')}</dl></details>`;
/** Angeschnittener Zeitraum (vom Filter gekürzt, z. B. „Diese Woche“ als Monat) → „nur 30.11.2026“ bzw. '' */
const finTeil = (p) => (p?.teil ? `nur ${finZr(p.teil.von, p.teil.bis)}` : '');

/** Spalten der P&L für die gewählte Art → { spalten: [{ kopf, sub, p, summe? }], chart: [{ label, kurz, umsatz, gewinn, marge }] (chronologisch), mehr } */
function finPnlSpalten() {
  if (FIN_ART === 'ytd') {
    const y = FIN.ytd, v = y.vorjahr;
    return { spalten: [{ kopf: `YTD ${y.von.slice(0, 4)}`, sub: finZr(y.von, y.bis), p: y, summe: true }, { kopf: `Vorjahr ${v.von.slice(0, 4)}`, sub: `bis ${finTag(v.bis).slice(0, 6)}`, p: v }],
      chart: [{ label: `Vorjahr ${v.von.slice(0, 4)} (${finZr(v.von, v.bis)})`, kurz: `${v.von.slice(0, 4)} bis ${finTag(v.bis).slice(0, 6)}`, ...v }, { label: `YTD ${y.von.slice(0, 4)} (${finZr(y.von, y.bis)})`, kurz: `${y.von.slice(0, 4)} YTD`, ...y }], mehr: 0 };
  }
  const liste = FIN.perioden?.[FIN_ART] || [];
  const zeigen = liste.slice(0, FIN_SPALTEN_MAX[FIN_ART]);
  const z = FIN.zeitraum;
  return {
    spalten: [{ kopf: 'Zeitraum', sub: FIN_ZR === 'gesamt' ? `bis ${finTag(z.bis)}` : finZr(z.von, z.bis), p: FIN.summe, summe: true },
      ...zeigen.map((p) => ({ kopf: FIN_ART === 'woche' ? p.kurz : FIN_ART === 'tag' ? p.label.slice(0, 2) + ' ' + p.kurz : p.label,
        sub: finTeil(p) || (FIN_ART === 'woche' ? finZr(p.von, p.bis) : FIN_ART === 'tag' ? p.von.slice(0, 4) : ''), teil: !!p.teil, p }))],
    // ...p zuerst: label im Tooltip mit dem gezählten Teil eines angeschnittenen Zeitraums
    chart: liste.map((p) => ({ ...p, label: p.teil ? `${p.label} – ${finTeil(p)}` : p.label, kurz: p.kurz })).reverse(),
    mehr: Math.max(0, liste.length - zeigen.length) + (FIN.gekuerzt?.[FIN_ART] ? 1 : 0),
  };
}

function finPnl() {
  const { spalten, chart, mehr } = finPnlSpalten();
  const fixAn = (FIN.einstellungen?.fixkostenMonat || 0) > 0 && spalten.some((s) => s.p.fixkosten !== undefined);
  const zeilen = [...FIN_PNL, ...(fixAn ? FIN_PNL_FIX : [])];
  const leer = !FIN.summe.bestellungen && FIN_ART !== 'ytd';
  const karte = $('#fin-pnl-karte');
  karte.innerHTML = `
    <div class="fin-kopf"><h2>📊 Konsolidierte P&amp;L <small>— Gewinn vor Steuern</small></h2>
      <div class="chips" role="group" aria-label="Zeiträume">${FIN_ARTEN.map(([k, l]) => `<button class="chip${FIN_ART === k ? ' on' : ''}" data-fin-art="${k}" aria-pressed="${FIN_ART === k}">${l}</button>`).join('')}</div></div>
    ${leer ? `<p class="empty">Im gewählten Zeitraum gibt es noch keine bezahlte Bestellung${FIN.offen?.length ? ' – offene Rechnungen stehen unten unter „Offen“' : ''}.</p>` : `
    <div class="fin-legende" aria-hidden="true"><span><i style="background:${FIN_FARBE.umsatz}"></i>Umsatz nach Erstattungen</span><span><i style="background:${FIN_FARBE.gewinn}"></i>Gewinn (Deckungsbeitrag)</span></div>
    <div class="fin-chart" id="fin-chart"></div>`}
    <div class="tbl-wrap"><table class="fin fin-pnl">
      <thead><tr><th>Posten</th>${spalten.map((s) => `<th class="num${s.summe ? ' summe' : ''}">${esc(s.kopf)}${s.sub ? `<small${s.teil ? ' class="fin-teil"' : ''}>${esc(s.sub)}</small>` : ''}</th>`).join('')}</tr></thead>
      <tbody>${zeilen.map((r) => `<tr class="${r.cls || ''}"><td${r.t ? ` title="${esc(r.t)}"` : ''}>${esc(r.l)}</td>${spalten.map((s) => `<td class="num${s.summe ? ' summe' : ''}">${r.w(s.p)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>
    ${mehr ? `<p class="muted" style="margin-top:8px">Die Tabelle zeigt die ${FIN_SPALTEN_MAX[FIN_ART]} neuesten Zeiträume – ältere über einen engeren Zeitraum oben (die Spalte „Zeitraum“ zählt alle).</p>` : ''}
    <p class="fin-lesen"><b>So liest du die P&amp;L:</b> Listenumsatz − Rabatte = <b>Warenumsatz</b> · + Versanderlöse = <b>Gesamtumsatz</b> · − Erstattungen =
      <b>Umsatz nach Erstattungen</b> (der „Umsatz“ der Kennzahlen) · − Kosten = <b>Gewinn</b> (Deckungsbeitrag) · Marge = Gewinn ÷ Umsatz nach Erstattungen${fixAn ? ' · − Fixkosten = <b>Ergebnis nach Fixkosten</b>' : ''}.</p>
    ${finErklaert('Alle Posten erklärt', zeilen)}
    <ul class="fin-notiz">
      ${spalten.some((s) => s.teil) ? '<li>„nur …“ unter einem Zeitraum: Er ist vom gewählten Filter angeschnitten – gezählt ist nur dieser Teil.</li>' : ''}
      <li>Gewinn = Umsatz nach Erstattungen − geschätzte Kosten (Material, Druck, Arbeit, Verpackung, Versand, Zahlungsgebühren, Provisionen) – <b>vor Steuern</b>${fixAn ? ' und vor Fixkosten (darunter „Ergebnis nach Fixkosten“)' : ''}.</li>
      <li>${FIN.kleinunternehmer ? 'Kleinunternehmer (§ 19 UStG): Umsätze ohne Umsatzsteuer – Brutto = Netto.' : 'Umsätze netto (ohne Umsatzsteuer, wie auf der Rechnung).'} Bestellungen mit Rechnung nach Regelbesteuerung sind immer netto gerechnet.</li>
      <li>Gezählt werden bezahlte, nicht stornierte Bestellungen am Bestelldatum (deutsche Zeit); Wochen = Kalenderwochen Mo–So. Erstattungen zählen zur Bestellung.</li>
    </ul>`;
  if (!leer) finChart(chart.slice(-finChartAnzahl()));
}
/** So viele Zeiträume passen ins Diagramm (je Gruppe ≥ 22 px) */
const finChartAnzahl = () => Math.max(2, Math.floor((Math.max(300, $('#fin-chart')?.clientWidth || 600) - 66) / 22));

/** Säulendiagramm Umsatz/Gewinn je Zeitraum (Inline-SVG, eine Achse, Basis 0; Gewinn kann unter die Null gehen) mit Tooltip je Zeitraum */
function finChart(daten) {
  const box = $('#fin-chart');
  if (!box || !daten.length) return;
  const W = Math.max(300, Math.round(box.clientWidth || 600)), H = W < 520 ? 190 : 230;
  const padL = 62, padR = 6, padT = 12, padB = 24;
  const n = daten.length, slot = (W - padL - padR) / n;
  const nice = (v) => { if (!v) return 0; const e = 10 ** Math.floor(Math.log10(Math.abs(v))); const f = Math.abs(v) / e; return Math.sign(v) * (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e; };
  const werte = daten.flatMap((d) => [d.umsatz, d.gewinn]);
  let max = nice(Math.max(0, ...werte)), min = nice(Math.min(0, ...werte));
  if (max === min) max = 10;
  const y = (v) => padT + ((H - padT - padB) * (max - v)) / (max - min);
  const ticks = [...new Set([min, min < 0 && max > 0 ? 0 : null, max > 0 && min === 0 ? max / 2 : null, max].filter((t) => t !== null))];
  const tickText = (t) => `${Math.round(t).toLocaleString('de-DE')} €`;
  const bw = Math.max(3, Math.min(24, (slot - 6) / 2 - 1));
  // Säule mit 4-px-Rundung am Datenende, eckig an der Nulllinie
  const saeule = (x, w, wert) => {
    const y0 = y(0), y1 = y(wert), r = Math.min(4, w / 2, Math.abs(y1 - y0));
    if (Math.abs(y1 - y0) < 0.5) return '';
    return y1 < y0
      ? `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + r}V${y0}Z`
      : `M${x},${y0}V${y1 - r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 - r}V${y0}Z`;
  };
  const jede = Math.max(1, Math.ceil(54 / slot));   // Beschriftung nur so oft, dass nichts überlappt (die neueste immer)
  let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Umsatz und Gewinn je Zeitraum (Werte in der Tabelle darunter)">`;
  svg += ticks.map((t) => `<line class="${t === 0 ? 'null' : 'grid'}" x1="${padL}" x2="${W - padR}" y1="${y(t)}" y2="${y(t)}"></line><text x="${padL - 8}" y="${y(t) + 4}" text-anchor="end">${esc(tickText(t))}</text>`).join('');
  if (!ticks.includes(0)) svg += `<line class="null" x1="${padL}" x2="${W - padR}" y1="${y(0)}" y2="${y(0)}"></line>`;
  daten.forEach((d, i) => {
    const x0 = padL + i * slot + (slot - (2 * bw + 2)) / 2;
    svg += `<path d="${saeule(x0, bw, d.umsatz)}" fill="${FIN_FARBE.umsatz}"></path><path d="${saeule(x0 + bw + 2, bw, d.gewinn)}" fill="${FIN_FARBE.gewinn}"></path>`;
    if ((n - 1 - i) % jede === 0) svg += `<text x="${padL + i * slot + slot / 2}" y="${H - 6}" text-anchor="middle">${esc(d.kurz)}</text>`;
  });
  daten.forEach((d, i) => { svg += `<rect class="hit" x="${padL + i * slot}" y="${padT}" width="${slot}" height="${H - padT - padB}" data-fin-i="${i}" tabindex="0" aria-label="${esc(`${d.label}: Umsatz ${money(d.umsatz)}, Gewinn ${money(d.gewinn)}`)}"></rect>`; });
  svg += '</svg>';
  box.innerHTML = `${svg}<div class="fin-tip" hidden></div>`;
  const tip = $('.fin-tip', box);
  const zeigen = (el) => {
    const d = daten[+el.dataset.finI];
    if (!d) return;
    // Tooltip aus Textknoten (Bezeichnungen nie als HTML)
    tip.replaceChildren();
    const kopf = document.createElement('div'); kopf.className = 't-h'; kopf.textContent = d.label; tip.append(kopf);
    for (const [farbe, name, wert] of [[FIN_FARBE.umsatz, 'Umsatz', money(d.umsatz)], [FIN_FARBE.gewinn, 'Gewinn', money(d.gewinn)], [null, 'Marge', finPct(d.marge)], [null, 'Bestellungen', String(d.bestellungen)]]) {
      const z = document.createElement('div');
      if (farbe) { const k = document.createElement('i'); k.className = 't-k'; k.style.background = farbe; z.append(k); }
      const b = document.createElement('b'); b.textContent = wert; z.append(b, ` ${name}`);
      tip.append(z);
    }
    tip.hidden = false;
    const r = el.getBoundingClientRect(), br = box.getBoundingClientRect();
    // neben die Säulen (rechte Hälfte: links daneben, sonst rechts daneben) — der Tooltip verdeckt nie den Zeitraum, um den es geht
    const mitte = r.left - br.left + r.width / 2, rechts = mitte > br.width / 2;
    const links = rechts ? r.left - br.left - tip.offsetWidth - 4 : r.right - br.left + 4;
    tip.style.left = `${Math.min(Math.max(0, links), br.width - tip.offsetWidth)}px`; tip.style.top = '4px';
  };
  const weg = () => { tip.hidden = true; };
  box.querySelectorAll('.hit').forEach((el) => {
    el.addEventListener('pointerenter', () => zeigen(el)); el.addEventListener('pointerdown', () => zeigen(el));
    el.addEventListener('focus', () => zeigen(el)); el.addEventListener('blur', weg);
    // Maus: beim Verlassen weg; Finger: bleibt stehen, bis woanders getippt wird (pointerleave kommt beim Touch schon mit dem Loslassen)
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') weg(); });
  });
}
document.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('#fin-chart .hit')) { const t = $('#fin-chart .fin-tip'); if (t) t.hidden = true; } });

// --- Positionen (Produktebene)
const finRabattTeile = (z) => [['Menge', z.rabatte.menge], ['Aktion', z.rabatte.aktion], ['Set', z.rabatte.set], ['Gutschein', z.rabatte.gutschein], ['Empf.-Code', z.rabatte.empfehlung]];
const finBetrag = (v) => (Number(v) || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Aufschlüsselung als kurze Zeilen [„Set 3,29“, …] — nur Teile ≠ 0 (je eine kleine Zeile unter dem Betrag; Euro steht darüber) */
const finTeile = (liste) => liste.filter(([, v]) => v).map(([k, v]) => `${k} ${finBetrag(v)}`);
/** Spalten der Positions-Tabelle: geld(z) = Betrag (Summe in der Fußzeile), nur = 'alle' (nur mit „Alle Spalten“), detail = Zusatzzeile kompakt */
const FIN_SPALTEN = [
  // kompakt: Bestellnummer unter dem Datum (die Tabelle passt so bei 1440 px ohne Scrollen); mit „Alle Spalten“ eigene Spalte
  { key: 'datum', label: 'Bestelldatum', t: 'Bestelldatum in deutscher Zeit; darunter Bestellnummer (antippen öffnet die Bestellung) und Position', wert: (z) => z.zeit, zelle: (z) => `${esc(finTag(z.datum))}<small>${esc(finUhr(z.zeit))}</small>${FIN_ALLE ? ''
    : `<button class="link fin-nr" data-fin-order="${esc(z.orderId)}" title="Bestellung öffnen">${esc(shortId(z.orderId))}</button><small>Pos. ${esc(z.pos)}${z.zahlart === 'paypal' ? ' · PayPal' : ''}</small>`}` },
  { key: 'bestellung', label: 'Bestellung', nur: 'alle', wert: (z) => `${z.orderId}#${String(z.pos).padStart(3, '0')}`,
    zelle: (z) => `<button class="link" data-fin-order="${esc(z.orderId)}" title="Bestellung öffnen">${esc(shortId(z.orderId))}</button><small>Pos. ${esc(z.pos)}${z.zahlart === 'paypal' ? ' · PayPal' : ''}</small>` },
  { key: 'code', label: 'Design-Code', t: 'Code des Entwurfs (über ihn findet man das Design wieder)', wert: (z) => z.code || '', zelle: (z) => (z.code ? `<code>${esc(z.code)}</code>` : '<span class="muted">—</span>') },
  { key: 'produkt', label: 'Produkt / Form', wert: (z) => z.produkt, zelle: (z) => esc(z.produkt), cls: 'produkt' },
  { key: 'menge', label: 'Menge', num: true, wert: (z) => z.menge, zelle: (z) => esc(z.menge), stk: true },
  { key: 'listenpreis', label: 'Listen\u00adpreis', t: 'Normalpreis × Menge, vor allen Rabatten', geld: (z) => z.listenpreis },
  { key: 'rabatte', label: 'Rabatte', t: 'Mengenrabatt, Aktion, Set-Rabatt, Gutschein, Empfehlungscode', geld: (z) => z.rabatte.summe,
    detail: (z) => [...finTeile(finRabattTeile(z)), ...(z.gutscheinCode ? [z.gutscheinCode] : [])] },
  { key: 'r_menge', label: 'Mengen\u00adrabatt', geld: (z) => z.rabatte.menge, nur: 'alle' },
  { key: 'r_aktion', label: 'Aktion', geld: (z) => z.rabatte.aktion, nur: 'alle' },
  { key: 'r_set', label: 'Set-Rabatt', geld: (z) => z.rabatte.set, nur: 'alle' },
  { key: 'r_gutschein', label: 'Gutschein', geld: (z) => z.rabatte.gutschein, nur: 'alle', detail: (z) => (z.rabatte.gutschein ? z.gutscheinCode : '') },
  { key: 'r_empfehlung', label: 'Empfehlungs\u00adcode', geld: (z) => z.rabatte.empfehlung, nur: 'alle', detail: (z) => (z.rabatte.empfehlung ? z.gutscheinCode : '') },
  { key: 'verkaufspreis', label: 'Verkaufs\u00adpreis', t: 'Listenpreis − Rabatte: was die Kundschaft für die Position gezahlt hat (ohne Versand; bei Umsatzsteuer netto)', geld: (z) => z.verkaufspreis, detail: (z) => (z.ust ? 'netto' : '') },
  { key: 'produktion', label: 'Produktions\u00adkosten', t: 'Material + Druck + Arbeit/Gravur (Schätzung aus den Kostensätzen)', geld: (z) => z.produktion,
    detail: (z) => `${z.gramm} g · ${fmtDur(z.minuten)}` },
  { key: 'material', label: 'Material', geld: (z) => z.material, nur: 'alle', detail: (z) => `${z.gramm} g` },
  { key: 'druck', label: 'Druck', geld: (z) => z.druck, nur: 'alle', detail: (z) => fmtDur(z.minuten) },
  { key: 'arbeit', label: 'Arbeit & Gravur', geld: (z) => z.arbeit, nur: 'alle', detail: (z) => (z.gravur ? `Gravur ${money(z.gravur)}` : '') },
  // Versand: Kosten abzüglich des Versanderlöses der Bestellung (Anteil der Position) — die Zeilen darunter zeigen beides („Versand 5,49“,
  // „− Erlös 4,90“), damit „0,59“ nicht als Versandkosten gelesen wird; ist der Versandsatz kleiner als der Erlös, wird der Betrag negativ
  // (Gewinn am Versand). Zwei kurze Zeilen statt einer langen: die Tabelle passt bei 1440 px weiter ohne Scrollen
  { key: 'sonstige', label: 'Sonstige Kosten', kopfSub: 'Versand nach Erlös', t: 'Anteilig je Bestellung: Verpackung, Versandkosten abzüglich des Versanderlöses (was die Kundschaft für den Versand gezahlt hat – kann den Betrag ins Minus drehen), Zahlungsgebühr; Provision der Position', geld: (z) => z.sonstige,
    detail: (z) => [...finTeile([['Verp.', z.verpackung], ['Versand', z.versandkosten]]), ...(z.versanderloes ? [`− Erlös ${finBetrag(z.versanderloes)}`] : []),
      ...finTeile([['Gebühr', z.zahlung], ['Prov.', z.provision]])] },
  { key: 'verpackung', label: 'Verpackung', geld: (z) => z.verpackung, nur: 'alle' },
  { key: 'versand', label: 'Versand (Kosten − Erlös)', geld: (z) => Math.round((z.versandkosten - z.versanderloes) * 100) / 100, nur: 'alle',
    detail: (z) => `${finBetrag(z.versandkosten)} − ${finBetrag(z.versanderloes)}` },
  { key: 'zahlung', label: 'Zahlungs\u00adgebühr', geld: (z) => z.zahlung, nur: 'alle' },
  { key: 'provision', label: 'Provision', geld: (z) => z.provision, nur: 'alle' },
  { key: 'erstattung', label: 'Erstattung', t: 'Anteil an einer erledigten Gutschrift/Erstattung', geld: (z) => z.erstattung, wennNoetig: true },
  { key: 'umsatz', label: 'Umsatz nach Erstattung', t: 'Verkaufspreis + Versanderlös − Erstattung – Grundlage der Marge (Summe = „Umsatz nach Erstattungen“ der P&L)', geld: (z) => z.umsatz, nur: 'alle' },
  { key: 'profit', label: 'Profit', t: 'Verkaufspreis − Produktionskosten − sonstige Kosten − Erstattung (vor Steuern)', geld: (z) => z.profit, vz: true },
  // Marge wie in der P&L (eine Definition): Profit ÷ Umsatz nach Erstattung — die Fußzeile ergibt so genau die Marge der P&L
  { key: 'marge', label: 'Marge', t: 'Profit ÷ Umsatz der Position (Verkaufspreis + Versanderlös − Erstattung) – wie die Marge der P&L', num: true, wert: (z) => (z.marge === null ? -Infinity : z.marge), zelle: (z) => finPct(z.marge) },
  { key: 'gramm', label: 'Filament', num: true, nur: 'alle', wert: (z) => z.gramm, zelle: (z) => `${esc(z.gramm)} g` },
  { key: 'minuten', label: 'Druckzeit', num: true, nur: 'alle', wert: (z) => z.minuten, zelle: (z) => esc(fmtDur(z.minuten)) },
];
/** sichtbare Spalten: kompakt ohne Aufschlüsselung; „Erstattung“ kompakt nur, wenn es im Zeitraum eine gibt */
const finSpalten = (liste = FIN?.zeilen || []) => FIN_SPALTEN.filter((s) => (!s.nur || FIN_ALLE) && (!s.wennNoetig || FIN_ALLE || liste.some((z) => s.geld(z))));
const finGefiltert = () => {
  const q = finSuche(FIN_Q);
  const liste = q ? FIN.zeilen.filter((z) => finSuche(z.orderId).includes(q) || finSuche(z.code).includes(q)) : FIN.zeilen.slice();
  const sp = FIN_SPALTEN.find((s) => s.key === FIN_SORT.key) || FIN_SPALTEN[0];
  const wert = sp.wert || sp.geld;
  return liste.sort((a, b) => {
    const x = wert(a), y = wert(b);
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'de');
    return (c || String(a.zeit).localeCompare(String(b.zeit)) || a.pos - b.pos) * FIN_SORT.dir;
  });
};

/** Karte „Positionen“: Kopf (Suche, Spalten, CSV) einmal aufbauen — die Suche behält beim Tippen den Fokus —, danach nur die Tabelle */
function finZeilenKarte() {
  const karte = $('#fin-zeilen-karte');
  if (!$('#fin-suche')) {
    karte.innerHTML = `<div class="fin-kopf"><h2>🏺 P&amp;L je Position <small id="fin-zeilen-n"></small></h2>
      <div class="row" style="margin-left:auto">
        <input type="search" id="fin-suche" placeholder="Design-Code oder Bestellnummer" aria-label="Positionen durchsuchen" autocomplete="off" style="min-width:0;flex:1 1 220px">
        <button class="chip" data-fin-alle aria-pressed="false">Alle Spalten</button>
        <button class="ghost mini" data-fin-csv title="Positionen als CSV (Semikolon, Dezimalkomma)">⬇ CSV</button>
      </div></div>
      <div id="fin-zeilen-tab"></div>`;
    $('#fin-suche').value = FIN_Q;
    $('#fin-suche').addEventListener('input', (e) => { FIN_Q = e.target.value; FIN_MAX = FIN_SCHRITT; finZeilenTabelle(); });
  }
  const b = $('[data-fin-alle]', karte);
  b.classList.toggle('on', FIN_ALLE); b.setAttribute('aria-pressed', String(FIN_ALLE));
  finZeilenTabelle();
}
function finZeilenTabelle() {
  const liste = finGefiltert(), sp = finSpalten(FIN.zeilen);
  $('#fin-zeilen-n').textContent = `— ${liste.length} ${liste.length === 1 ? 'Position' : 'Positionen'}${FIN_Q ? ` (Suche „${FIN_Q}“)` : ''}`;
  if (!liste.length) {
    $('#fin-zeilen-tab').innerHTML = `<p class="empty">${FIN.zeilen.length ? 'Keine Position passt zur Suche.' : 'Im gewählten Zeitraum gibt es keine bezahlten Bestellungen.'}</p>`;
    return;
  }
  const kopf = sp.map((s) => {
    const on = FIN_SORT.key === s.key;
    return `<th class="${s.num || s.geld ? 'num' : ''}"${s.t ? ` title="${esc(s.t)}"` : ''}><button class="fin-sort${on ? ' on' : ''}" data-fin-sort="${s.key}" aria-label="Sortieren nach ${esc(s.label)}"><span>${esc(s.label)}${s.kopfSub ? `<small>${esc(s.kopfSub)}</small>` : ''}</span><span class="pf">${on ? (FIN_SORT.dir < 0 ? '▼' : '▲') : '↕'}</span></button></th>`;
  }).join('');
  const v0 = (s, z) => s.geld(z);
  const zelle = (s, z) => {
    if (s.geld) {
      const d = s.detail && (!FIN_ALLE || s.nur) ? s.detail(z) : '';
      return `<td class="num">${s.vz ? finVz(v0(s, z)) : money(v0(s, z))}${(Array.isArray(d) ? d : d ? [d] : []).map((t) => `<small>${esc(t)}</small>`).join('')}</td>`;
    }
    return `<td class="${s.num ? 'num' : ''}${s.cls ? ` ${s.cls}` : ''}">${s.zelle(z)}</td>`;
  };
  const sichtbar = liste.slice(0, FIN_MAX);
  // Fußzeile: Summe ALLER gefilterten Positionen in ganzen Cent (gleiche Zahlen wie die P&L, wenn nicht gesucht wird)
  const summe = (f) => liste.reduce((s, z) => s + finCt(f(z)), 0) / 100;
  const fuss = sp.map((s, i) => {
    if (i === 0) return `<td>Summe<small>${liste.length} Pos.</small></td>`;
    if (s.geld) { const v = summe(s.geld); return `<td class="num">${s.vz ? finVz(v) : money(v)}</td>`; }
    if (s.stk) return `<td class="num">${liste.reduce((t, z) => t + z.menge, 0)}</td>`;
    if (s.key === 'marge') { const u = summe((z) => z.umsatz); return `<td class="num">${finPct(u > 0 ? summe((z) => z.profit) / u : null)}</td>`; }
    return '<td></td>';
  }).join('');
  $('#fin-zeilen-tab').innerHTML = `<div class="tbl-wrap"><table class="fin fin-zeilen">
      <thead><tr>${kopf}</tr></thead>
      <tbody>${sichtbar.map((z) => `<tr>${sp.map((s) => zelle(s, z)).join('')}</tr>`).join('')}</tbody>
      <tfoot><tr>${fuss}</tr></tfoot>
    </table></div>
    ${liste.length > sichtbar.length ? `<p style="margin-top:10px"><button class="ghost mini" data-fin-mehr>Weitere ${Math.min(FIN_SCHRITT, liste.length - sichtbar.length)} von ${liste.length - sichtbar.length} zeigen</button> <small class="muted">Die Summe zählt alle ${liste.length} Positionen.</small></p>` : ''}
    ${finErklaert('Alle Spalten erklärt', sp.map((s) => ({ l: s.label.replace(/\u00ad/g, ''), t: s.t })))}`;
}

function finOffen() {
  const l = FIN.offen || [];
  $('#fin-offen-karte').innerHTML = `<h2>⏳ Offen (noch nicht bezahlt) <span class="badge">${l.length}</span></h2>
    <p class="muted">Rechnungen im Zeitraum, deren Zahlung noch aussteht – sie zählen erst mit „Zahlung eingegangen“ (Bestellungen). ${l.length ? `Möglicher Umsatz <b>${money(FIN.offenSumme.umsatz)}</b>, möglicher Gewinn <b>${money(FIN.offenSumme.gewinn)}</b>.` : ''}</p>
    ${l.length ? `<div class="tbl-wrap" style="margin-top:8px"><table class="fin fin-mini"><thead><tr><th>Bestellung</th><th class="num">Umsatz</th><th class="num">mögl. Gewinn</th><th class="num">offen seit</th></tr></thead><tbody>
      ${l.map((o) => `<tr><td><button class="link" data-fin-order="${esc(o.orderId)}">${esc(shortId(o.orderId))}</button><small>${esc(finTag(o.datum))} · ${o.zahlart === 'paypal' ? 'PayPal' : 'Überweisung'}</small></td><td class="num">${money(o.umsatz)}</td><td class="num">${finVz(o.gewinn)}</td><td class="num">${o.tage === 0 ? 'heute' : o.tage === 1 ? '1 Tag' : `${esc(o.tage)} Tagen`}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="empty">Keine offenen Rechnungen im Zeitraum.</p>'}`;
}

function finAus() {
  const l = FIN.ausgeschlossen || [], ng = FIN.nichtGezaehlt || {};
  const weitere = [ng.storniert ? `${ng.storniert} stornierte` : '', ng.kasse ? `${ng.kasse} nie abgeschlossene Kasse${ng.kasse === 1 ? '' : 'n'}` : ''].filter(Boolean).join(' und ');
  $('#fin-aus-karte').innerHTML = `<h2>🧪 Nicht in der Auswertung <span class="badge">${l.length}</span></h2>
    <p class="muted">Zum Beispiel Testbestellungen – im Bestell-Drawer unter „📈 Finanzauswertung“ ausnehmen.${weitere ? ` Außerdem zählen im Zeitraum ${esc(weitere)} nicht.` : ''}</p>
    ${l.length ? `<div class="tbl-wrap" style="margin-top:8px"><table class="fin fin-mini"><thead><tr><th>Bestellung</th><th class="num">Rechnungs&shy;betrag</th></tr></thead><tbody>
      ${l.map((o) => `<tr><td><button class="link" data-fin-order="${esc(o.orderId)}">${esc(shortId(o.orderId))}</button><small>${esc(finTag(o.datum))} · ${esc(typeof stLabel === 'function' ? stLabel(o.status) : o.status)}${o.bezahlt || o.status === 'bezahlt' ? '' : ' · Zahlung offen'}</small>
        <button class="ghost mini" style="margin-top:6px" data-fin-wieder="${esc(o.orderId)}">↺ Wieder aufnehmen</button></td><td class="num">${money(o.betrag)}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="empty">Keine ausgenommenen Bestellungen im Zeitraum.</p>'}`;
}

// --- Kostensätze (settings.finanzen)
const finZahlText = (v) => (Number(v) || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
function finKosten() {
  const karte = $('#fin-kosten-karte');
  const e = FIN.einstellungen || {}, std = FIN.standard || {}, felder = FIN.felder || [];
  const offen = !!FIN_KOSTEN_ENTWURF;
  const wert = (k) => (FIN_KOSTEN_ENTWURF && FIN_KOSTEN_ENTWURF[k] !== undefined ? FIN_KOSTEN_ENTWURF[k] : finZahlText(e[k]));
  const pr = FIN.druck || {}, h0 = FIN.normalHeight?.vase || 150;
  const ae = karte.contains(document.activeElement) ? document.activeElement : null;
  const fokus = ae ? { id: ae.id, a: ae.selectionStart, b: ae.selectionEnd } : null;   // Cursor bleibt beim Neuzeichnen (Nachladen im Hintergrund)
  karte.innerHTML = `<h2>⚙️ Kostensätze <small>— Grundlage aller Kosten oben (nur Inhaber)</small></h2>
    <p class="muted">${e.gespeichertAt ? `Zuletzt gespeichert am ${esc(new Date(e.gespeichertAt).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}${e.gespeichertVon ? ` von ${esc(e.gespeichertVon)}` : ''}.` : '<b>Noch nicht gespeichert – alle Werte sind Standard-Schätzungen.</b>'}
      ${FIN.kleinunternehmer ? 'Als Kleinunternehmer ziehst du keine Vorsteuer ab: Kosten bitte <b>brutto</b> eintragen (so, wie du sie bezahlst).' : 'Mit Umsatzsteuer: Kosten bitte <b>netto</b> eintragen (die Vorsteuer bekommst du zurück).'}</p>
    <div class="fin-kosten">
      ${felder.map((f) => `<label><span>${esc(f.label)} <small>(${esc(f.einheit)})</small></span>
        <input type="text" inputmode="decimal" id="fin-k-${esc(f.key)}" data-fin-k="${esc(f.key)}" value="${esc(wert(f.key))}" autocomplete="off">
        <small>Standard ${esc(finZahlText(std[f.key]))}${!e.gespeichertAt ? ' <span class="badge fin-schaetz">Schätzwert</span>' : ''}${f.key === 'paypalProzent' || f.key === 'paypalFix' ? ' · bitte mit deinem PayPal-Konto abgleichen' : ''}</small></label>`).join('')}
      <label><span>Fixkosten ab <small>(Datum; leer = ab dem Monat der ersten bezahlten Bestellung)</small></span>
        <input type="date" id="fin-k-fixkostenAb" data-fin-k="fixkostenAb" value="${esc(FIN_KOSTEN_ENTWURF?.fixkostenAb ?? e.fixkostenAb ?? '')}">
        <small>${FIN.fixkostenAb ? `wirkt ab ${esc(finTag(FIN.fixkostenAb))}` : 'noch keine bezahlte Bestellung'}</small></label>
    </div>
    <div class="row" style="margin-top:14px">
      <button class="acc" data-fin-k-speichern>💾 Kostensätze speichern</button>
      <button class="ghost" data-fin-k-verwerfen id="fin-k-verwerfen"${offen ? '' : ' hidden'}>Eingaben verwerfen</button><span class="muted" id="fin-k-offen"${offen ? '' : ' hidden'}>● ungespeichert</span>
    </div>
    <ul class="fin-notiz">
      <li>Gramm und Druckzeit je Vase kommen aus ⚙️ System → Druck-Schätzwerte (Vase ${esc(pr.gramsVase)} g / ${esc(fmtDur(pr.minutesVase || 0))} bei ${esc(h0)} mm Höhe), skaliert mit Höhe und Breite – dieselbe Schätzung wie die Druckwarteschlange. Lampenschirme rechnen mit einer eigenen Näherung aus Form, Größe und Oberfläche.</li>
      <li>Versandkosten und Verpackung gelten je Bestellung (ein Satz für Deutschland); die Versanderlöse (was die Kundschaft für den Versand zahlt) stehen in der P&amp;L als Umsatz.</li>
      <li>PayPal-Gebühr: Prozent vom per PayPal gezahlten Betrag plus fester Betrag je Zahlung. Standard 2,99 % + 0,39 € (Preisliste von PayPal Deutschland für Zahlungen mit PayPal) – deine echte Gebühr steht in PayPal unter Aktivitäten → Zahlung öffnen → „Gebühr“; bitte damit abgleichen. Überweisung: fester Betrag je Zahlung (meist 0).</li>
      <li>Nicht als Kosten erfasst: Nachdrucke aus Reklamationen, Fehldrucke, Rücksendekosten, Steuern. Fixkosten (Server, Software …) zieht die P&amp;L auf Monats-, Jahres- und YTD-Ebene ab.</li>
    </ul>`;
  const el = fokus?.id ? document.getElementById(fokus.id) : null;
  if (el) { el.focus({ preventScroll: true }); try { if (typeof fokus.a === 'number') el.setSelectionRange(fokus.a, fokus.b); } catch { /* Datumsfeld ohne Auswahl */ } }
}
async function finKostenSpeichern() {
  if (!FIN) return;
  const einstellungen = {};
  for (const f of FIN.felder || []) einstellungen[f.key] = ($(`#fin-k-${f.key}`)?.value ?? '').trim();
  einstellungen.fixkostenAb = $('#fin-k-fixkostenAb')?.value || '';
  const knopf = $('[data-fin-k-speichern]');
  if (knopf) knopf.disabled = true;
  try {
    const r = await api('/api/admin/finanzen/einstellungen', { method: 'POST', body: JSON.stringify({ stand: FIN.einstellungen?.gespeichertAt ?? null, einstellungen }) });
    if (!r.ok) {
      if (r.code === 'stand' && r.einstellungen) {
        // anderswo gespeichert: aktuellen Stand übernehmen, deine Eingaben bleiben im Formular — prüfen und noch einmal speichern
        FIN_KOSTEN_ENTWURF = { ...einstellungen };
        FIN.einstellungen = r.einstellungen;
        finKosten();
        return toast(`${r.error} Deine Eingaben stehen noch im Formular – bitte prüfen und noch einmal speichern.`, 'err', 8000);
      }
      // ungültiges Feld (feld vom Server): rot markieren und den Cursor hineinsetzen — die Meldung sagt, was fehlt
      const feld = r.feld ? document.getElementById(`fin-k-${r.feld}`) : null;
      if (feld) { feld.classList.add('fin-fehler'); feld.setAttribute('aria-invalid', 'true'); feld.focus(); try { feld.select(); } catch { /* Datumsfeld */ } }
      return toast(`❌ ${r.error || 'Speichern fehlgeschlagen'}`, 'err', 8000);
    }
    FIN_KOSTEN_ENTWURF = null;
    FIN.einstellungen = r.einstellungen;   // nur hier und in /api/admin/finanzen — /api/admin/data liefert die Kostensätze nicht (auch Mitarbeiter laden sie)
    toast('Kostensätze gespeichert – die Auswertung ist neu gerechnet.', 'ok');
    finLaden(true);
  } finally { if (knopf?.isConnected) knopf.disabled = false; }
}

// --- Bestell-Drawer: Schalter „nicht in der Auswertung“ (nur Inhaber)
function finDrawerHTML(o) {
  if (typeof istInhaber === 'function' && !istInhaber()) return '';
  const aus = o.finanzenAus === true;
  const stand = aus ? 'Zählt weder bei Umsatz noch bei Gewinn – steht im Bereich „📈 Financial Deep Dive“ unter „Nicht in der Auswertung“.'
    : (o.status || 'neu') === 'storniert' || o.storno?.nr ? 'Storniert – zählt nicht.'
      : !o.invoiceNo ? 'Kasse nie abgeschlossen – zählt nicht.'
        : o.paymentStatus === 'bezahlt' ? 'Zählt in der Auswertung (bezahlt, am Bestelldatum).' : 'Zählt erst nach dem Zahlungseingang – bis dahin unter „Offen“.';
  return `<div class="sect"><h3>📈 Finanzauswertung${aus ? ' <span class="badge">nicht in der Auswertung</span>' : ''}</h3>
    <label class="inline"><span class="switch"><input type="checkbox" data-fin-aus-order="${esc(o.orderId)}"${aus ? ' checked' : ''}><span></span></span> Nicht in der Auswertung (z. B. Testbestellung)</label>
    <p class="muted" style="margin-top:6px">${esc(stand)}</p></div>`;
}
async function finAusSetzen(id, aus) {
  const r = await api('/api/admin/finanzen/auswertung', { method: 'POST', body: JSON.stringify({ orderId: id, aus }) });
  if (!r.ok) {
    toast(`❌ ${r.error || 'Nicht gespeichert'}`, 'err', 6000);
    if (CUR === id) renderDrawer();
    return;
  }
  applyOrder(r.order);   // zeichnet Drawer und (im Bereich) die Auswertung neu
  toast(aus ? `${id}: nicht mehr in der Auswertung` : `${id}: wieder in der Auswertung`, 'ok');
}

// ---------------------------------------------------------------------------
// Bedienung (ein Listener für den Bereich, einer für den Drawer)
// ---------------------------------------------------------------------------
$('#pane-finanzen')?.addEventListener('click', (e) => {
  const t = e.target.closest?.('button, [data-fin-zr]');
  if (!t) return;
  const d = t.dataset;
  if (d.finZr) {
    if (d.finZr === 'eigen') { FIN_ZR = 'eigen'; finMerken(); finFilter(); if (FIN_VON || FIN_BIS) finLaden(); else $('#fin-von')?.focus(); return; }
    FIN_ZR = d.finZr; finMerken(); finFilter(); return finLaden();
  }
  if (d.finEigen !== undefined) {
    FIN_VON = $('#fin-von').value; FIN_BIS = $('#fin-bis').value;
    if (FIN_VON && FIN_BIS && FIN_VON > FIN_BIS) return toast('„von“ liegt nach „bis“ – bitte den Zeitraum prüfen.', 'err');
    finMerken(); return finLaden();
  }
  if (d.finArt) { FIN_ART = d.finArt; finMerken(); return finPnl(); }
  if (d.finSort) { FIN_SORT = FIN_SORT.key === d.finSort ? { key: d.finSort, dir: -FIN_SORT.dir } : { key: d.finSort, dir: ['datum', 'bestellung', 'code', 'produkt'].includes(d.finSort) ? 1 : -1 }; return finZeilenTabelle(); }
  if (d.finAlle !== undefined) { FIN_ALLE = !FIN_ALLE; finMerken(); return finZeilenKarte(); }
  if (d.finMehr !== undefined) { FIN_MAX += FIN_SCHRITT; return finZeilenTabelle(); }
  if (d.finOrder) return openOrder(d.finOrder);
  if (d.finWieder) return finAusSetzen(d.finWieder, false);
  if (d.finCsv !== undefined) return finCsv();
  if (d.finNeu !== undefined) return finLaden();
  if (d.finZuKosten !== undefined) { $('#fin-kosten-karte').scrollIntoView({ behavior: 'smooth', block: 'start' }); setTimeout(() => $('#fin-k-filamentKg')?.focus({ preventScroll: true }), 400); return; }
  if (d.finKSpeichern !== undefined) return finKostenSpeichern();
  if (d.finKVerwerfen !== undefined) { FIN_KOSTEN_ENTWURF = null; return finKosten(); }
});
$('#pane-finanzen')?.addEventListener('input', (e) => {
  const k = e.target.dataset?.finK;
  if (!k) return;
  FIN_KOSTEN_ENTWURF = { ...(FIN_KOSTEN_ENTWURF || {}), [k]: e.target.value };
  if (e.target.classList.contains('fin-fehler')) { e.target.classList.remove('fin-fehler'); e.target.removeAttribute('aria-invalid'); }
  $('#fin-k-verwerfen').hidden = false; $('#fin-k-offen').hidden = false;   // ohne Neuzeichnen — Cursor bleibt, wo er ist
});
$('#pane-finanzen')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.target.id === 'fin-von' || e.target.id === 'fin-bis')) { e.preventDefault(); $('[data-fin-eigen]')?.click(); }
  if (e.key === 'Enter' && e.target.dataset?.finK) { e.preventDefault(); finKostenSpeichern(); }
});
document.addEventListener('change', (e) => {
  const id = e.target.dataset?.finAusOrder;
  if (id) finAusSetzen(id, e.target.checked);
});
// Diagramm an die Breite anpassen (Handy drehen, Fenster ziehen)
let FIN_RESIZE = 0;
window.addEventListener('resize', () => {
  clearTimeout(FIN_RESIZE);
  FIN_RESIZE = setTimeout(() => { if (typeof PANE !== 'undefined' && PANE === 'finanzen' && FIN) finPnl(); }, 200);
});

/** CSV der Positionen (gleicher Zeitraum, gleiche Suche) — mit Admin-Kopf geladen, nie mit dem Schlüssel in der Adresse */
async function finCsv() {
  const qs = FIN_ZR === 'eigen' ? new URLSearchParams({ ...(FIN_VON ? { von: FIN_VON } : {}), ...(FIN_BIS ? { bis: FIN_BIS } : {}) }) : new URLSearchParams({ zeitraum: FIN_ZR });
  if (FIN_Q.trim()) qs.set('q', FIN_Q.trim());
  let r;
  try { r = await fetch(`/api/admin/finanzen.csv?${qs}`, { headers: { 'x-admin-key': KEY() } }); } catch {
    return toast(`${KEINE_VERBINDUNG} – CSV nicht erstellt, keine Datei gespeichert.`, 'err', 6000);
  }
  if (r.status === 401) { setKey(''); return showLogin('auth'); }
  if (!r.ok || !/text\/csv/i.test(r.headers.get('content-type') || '')) {
    const j = await r.json().catch(() => null);
    return toast(`CSV-Export fehlgeschlagen${j?.error ? `: ${j.error}` : ` (${r.status})`} – keine Datei gespeichert.`, 'err', 6000);
  }
  const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '')?.[1] || 'formsam-finanzen.csv';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await r.blob());
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
  toast('CSV-Export gestartet', 'ok');
}
