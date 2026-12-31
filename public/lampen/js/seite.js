// formsam — Lampenschirme: Einstieg der Seite /lampen und Bedienung des Schirm-Konfigurators
// (geladen als <script type="module"> am Ende von lib/lampen-seite.js; Gerüst und Kennungen dort, Gestaltung in /lampen/lampen.css)
//
// Zustand ist die Konfiguration cfg des Geometrie-Moduls (lampen-geometrie.js: standard, normalisiere, bereiche, kodiere/dekodiere) —
// sie steht als ?s=<Kurzform> in der Adresse —, dazu Licht an/aus und hängend/stehend (stehend: zusätzlich &m=stehend).
// Ablauf nach jeder Änderung (setze): cfg normalisieren → Bedienelemente nachziehen (Regler-Bereiche hängen an Form, Größe und
// Oberfläche) → sofort die billigen Bilder (Maßskizze, Ersatzvorschau) → entprellt das Dreiecksnetz in Vorschau-Qualität aus dem Web
// Worker (schirm-arbeiter.js) → Bühne (lampen-3d.js, erst geladen, wenn der Konfigurator in Sicht kommt) und Druck-Check.
// Alles, was fehlen kann, darf fehlen: ohne baueSchirm, ohne Bühne oder ohne WebGL bleibt die gezeichnete Vorschau stehen; Listen
// (Formen, Oberflächen, Ideen) werden zur Laufzeit aus dem Modul gelesen, nichts ist hier fest verdrahtet.
// Kaufen (Abschnitt „Preis, Menge, Warenkorb“): nur, wenn der Server #ls-daten.kauf mitgibt (Produkt „lampe“ an) — der Preis kommt aus
// lampenPreis() und ist sofort da, in den Warenkorb darf der Schirm erst mit bestandenem Druck-Check.
import { initAnfrage, schirmEintragen } from './anfrage.js';
import * as B from './schirm-bilder.js';
import { lampenPreis } from '../../js/lampen-produkt.js';
import { KORB_GESPERRT, KORB_KEY, KORB_VOLL, MAX_MENGE, korbDazu, korbLesen, korbSchreiben, korbStueck, menge, zeilenSig } from '../../js/korb-speicher.js';

initAnfrage();

const $ = (id) => document.getElementById(id);
const REGLER_GROESSE = ['d', 'h', 'stufen'];
const REGLER_MUSTER = ['anzahl', 'tiefe', 'drall', 'dichte'];
const FAMILIEN = [
  ['gefaltet', 'Geformt', 'die dünne Wand selbst ist glatt, gewellt oder kantig'],   // Kennung „gefaltet“ bleibt (Geometrie)
  ['relief', 'Relief', 'das Muster steht aus der Wand hervor'],
  ['durchbrochen', 'Durchbrochen', 'die Wand hat Öffnungen'],
];
const ruhig = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Sätze aus dem Geometrie-Modul (satz der Formen, Oberflächen und Ideen, Hinweise): auf der Seite steht durchgehend der Halbgeviertstrich
const strich = (s) => String(s ?? '').replace(/\s*—\s*/g, ' – ');
/** Zahl in deutscher Schreibweise (Komma, echtes Minus) */
const zahl = (x, stellen = 1) => String(Math.round(x * 10 ** stellen) / 10 ** stellen).replace('.', ',').replace('-', '−');

let G = null;                    // Geometrie-Modul
let cfg = null;                  // aktuelle Konfiguration (immer normalisiert)
let licht = false;
let lichtStart = false;          // „&l=an“ in der Adresse: Licht schon beim Laden an
let modus = 'haengend';
let farben = [];                 // Farben des Shops, die sich in der Kurzform ausdrücken lassen
let groesseBeruehrt = false;     // hat jemand Ø/Höhe selbst verstellt? Sonst nimmt ein Formwechsel die Standardgröße der neuen Form
const gemerkt = new Map();       // je Oberfläche die zuletzt eingestellten Regler (anzahl, tiefe, drall, dichte)
let drallBewegt = false;         // wurde der Drall auf der aktuellen Oberfläche verstellt? Nur dann wandert er zu einer schon besuchten mit
let nachgezogen = [];            // Regler, deren Wert die Geometrie beim letzten Wechsel in den neuen Bereich gezogen hat
let info = null;                 // info des zuletzt gebauten Netzes (Maße, Gewicht, Druck-Check) — passt zu infoKode
let infoKode = '';
let fehlerKode = '';             // Form, deren Netz sich nicht bauen ließ — dann kommt kein Druck-Check mehr, und kaufen geht nicht

/* ---------- Daten der Seite ---------- */
function liesDaten() {
  try { return JSON.parse($('ls-daten').textContent) || {}; } catch { return {}; }
}
const farbeVon = (id) => farben.find((f) => f.id === id) || farben[0] || { id: 'elfenbein', name: 'Elfenbein', hex: '#efe9dc', finish: 'matt' };
const formVon = (id) => G.FORMEN.find((f) => f.id === id);
const oberflaecheVon = (id) => G.OBERFLAECHEN.find((o) => o.id === id);
/** Geometrie-Kurzform ohne die Farbe (das Netz hängt nicht an ihr) */
const formKode = (c) => G.kodiere({ ...c, farbe: 'x' });

/** cfg gültig machen; eine Farbe, die der Shop nicht (mehr) führt, wird die erste verfügbare */
function gueltig(c) {
  const n = G.normalisiere(c);
  if (farben.length && !farben.some((f) => f.id === n.farbe)) n.farbe = farben[0].id;
  return n;
}

/* ---------- Adresse ---------- */
function ausAdresse() {
  try {
    const p = new URLSearchParams(location.search);
    if (p.get('m') === 'stehend') modus = 'stehend';
    lichtStart = p.get('l') === 'an';                                          // nur genau dieser Wert schaltet das Licht ein
    const c = G.dekodiere(p.get('s') || '');
    return c ? gueltig(c) : null;
  } catch { return null; }
}
// Lampen – Farben: Führt der Shop die Farbe aus einem Link nicht (mehr) — anderer Server, im Admin entfernt oder abgeschaltet —, lädt der
// Schirm in einer Ersatzfarbe, und die Seite sagt es (start → melde). Ersatz: Ist die Form genau eine Idee, deren Farbe der Shop führt,
// deren Farbe (ein alter Link auf „Sternenhimmel“ in Tiefschwarz zeigt den Sternenhimmel von heute); sonst die erste Farbe des Shops
// (so weit tut es gueltig() schon). → Kennung der Farbe aus dem Link, wenn sie ersetzt wurde, sonst ''
function linkFarbeErsetzen() {
  let roh = '';
  try { roh = G.dekodiere(new URLSearchParams(location.search).get('s') || '')?.farbe || ''; } catch { return ''; }
  if (!roh || !cfg || !farben.length || farben.some((f) => f.id === roh)) return '';
  const k = formKode(cfg);
  const idee = (Array.isArray(G.INSPIRATIONEN) ? G.INSPIRATIONEN : []).find((i) => i?.cfg && farben.some((f) => f.id === i.cfg.farbe) && formKode(i.cfg) === k);
  if (idee) cfg = gueltig({ ...cfg, farbe: idee.cfg.farbe });
  return roh;
}
const adresse = () => `/lampen?s=${G.kodiere(cfg)}${modus === 'stehend' ? '&m=stehend' : ''}${licht ? '&l=an' : ''}`;
const link = () => `${location.origin}${adresse()}`;
let adresseZeit = 0;
/** Adresse nachziehen — entprellt (Safari erlaubt nur etwa 100 replaceState-Aufrufe in 30 Sekunden) und ohne Verlaufseintrag */
function schreibeAdresse() {
  clearTimeout(adresseZeit);
  adresseZeit = setTimeout(() => {
    try { history.replaceState(history.state, '', `${adresse()}${location.hash}`); } catch { /* gesperrt oder zu oft: die Seite läuft weiter */ }
  }, 350);
}

/* ---------- Kacheln ---------- */
// Spaltenzahl der Raster, Wunsch zuerst: a = schmale Spalte neben der Bühne, b = eine Spalte ab 641 px, c = Handy (lampen.css liest
// --ls-sp-a/-b/-c). Genommen wird die erste Zahl, bei der in keiner Gruppe eine Kachel allein in der letzten Reihe steht.
const SPALTEN = { formen: { a: [5, 4, 6], b: [7, 6, 5], c: [5, 4] }, oberflaechen: { a: [5, 4, 6], b: [7, 6, 5], c: [4, 5, 3] }, farben: { a: [6, 5, 7], b: [8, 7, 6], c: [4, 5, 3] } };
function setzeSpalten(el, anzahlen, wunsch) {
  for (const [k, liste] of Object.entries(wunsch)) {
    const sp = liste.find((c) => anzahlen.every((n) => n <= c || n % c !== 1)) ?? liste[0];
    el.style.setProperty(`--ls-sp-${k}`, String(sp));
  }
}
function baueFormen() {
  const el = $('ls-formen');
  if (!el) return;
  // Ein gemeinsamer Maßstab als Ausgangspunkt (größte Standardbreite und -höhe passen ins Bild); formBild lässt jede Silhouette
  // von dort ein Stück auf ihr eigenes Höchstmaß wachsen, damit auch flache Formen das Feld füllen
  const mm = B.formMassstab(G.FORMEN.map((f) => ({ d: f.d.std, h: f.h.std })));
  el.innerHTML = G.FORMEN.map((f) => {
    const punkte = G.profil({ form: f.id, d: f.d.std, h: f.h.std, oberflaeche: 'glatt' }, 40);
    return `<button type="button" class="ls-kachel" data-form="${esc(f.id)}" aria-pressed="false" title="${esc(strich(f.satz))}">${B.formBild(punkte, { mm })}<span class="ls-kachel-name">${esc(f.name)}</span></button>`;
  }).join('');
  setzeSpalten(el, [G.FORMEN.length], SPALTEN.formen);
  el.addEventListener('click', (e) => {
    const k = e.target.closest('button[data-form]');
    if (k) waehleForm(k.dataset.form);
  });
}
function baueOberflaechen() {
  const el = $('ls-oberflaechen');
  if (!el) return;
  const bekannt = new Set(FAMILIEN.map((f) => f[0]));
  const kachel = (o) => `<button type="button" class="ls-kachel" data-oberflaeche="${esc(o.id)}" aria-pressed="false" title="${esc(strich(o.satz))}">${B.musterBild(o.id)}<span class="ls-kachel-name">${esc(o.name)}</span></button>`;
  const gruppen = FAMILIEN.map(([id, name, klein]) => [name, klein, G.OBERFLAECHEN.filter((o) => o.familie === id)]);
  const rest = G.OBERFLAECHEN.filter((o) => !bekannt.has(o.familie));       // unbekannte Familie: ans Ende, ohne Überschrift verloren ginge sie
  if (rest.length) gruppen.push(['Weitere', '', rest]);
  const sichtbar = gruppen.filter((g) => g[2].length);
  el.innerHTML = sichtbar.map(([name, klein, liste], i) => {
    const tid = `ls-fam-${i}`;
    // Gibt es (noch) nur eine Familie, braucht sie keine Überschrift
    const kopf = sichtbar.length > 1 ? `<h4 class="ls-familie" id="${tid}">${esc(name)}${klein ? ` <small>${esc(klein)}</small>` : ''}</h4>` : '';
    return `${kopf}<div class="ls-kacheln"${kopf ? ` role="group" aria-labelledby="${tid}"` : ''}>${liste.map(kachel).join('')}</div>`;
  }).join('');
  setzeSpalten(el, sichtbar.map((g) => g[2].length), SPALTEN.oberflaechen);
  el.addEventListener('click', (e) => {
    const k = e.target.closest('button[data-oberflaeche]');
    if (k) waehleOberflaeche(k.dataset.oberflaeche);
  });
}
function baueFarben() {
  const el = $('ls-farben');
  if (!el) return;
  // Unter dem Namen klein, was die Farbe besonders macht: Aufpreis oder „auf Anfrage“ (nur mit kauf, sonst kennt die Seite beides nicht)
  const zusatz = (f) => (f.aufAnfrage ? 'auf Anfrage' : f.aufpreis > 0 ? `+${euro(f.aufpreis)}` : '');
  el.innerHTML = farben.map((f) => `<button type="button" class="ls-farbe" data-farbe="${esc(f.id)}" aria-pressed="false" style="--sw:${esc(f.hex)}" data-finish="${esc(f.finish)}"><span class="ls-farbe-feld" aria-hidden="true"></span><span class="ls-farbe-name">${esc(f.name)}</span>${zusatz(f) ? `<small class="ls-farbe-zusatz">${esc(zusatz(f))}</small>` : ''}</button>`).join('');
  setzeSpalten(el, [farben.length], SPALTEN.farben);
  el.addEventListener('click', (e) => {
    const k = e.target.closest('button[data-farbe]');
    if (k) setze({ ...cfg, farbe: k.dataset.farbe }, { grund: 'farbe' });
  });
}
const druecke = (behaelter, attribut, wert) => {
  for (const k of behaelter?.querySelectorAll(`button[data-${attribut}]`) || []) k.setAttribute('aria-pressed', String(k.dataset[attribut] === wert));
};

/* ---------- Wechsel von Form und Oberfläche ---------- */
function waehleForm(id) {
  const form = formVon(id);
  if (!form || id === cfg.form) return;
  let neu = { ...cfg, form: id };
  delete neu.stufen;
  // Größe behalten, wenn sie jemand eingestellt hat UND sie bei der neuen Form unverändert geht — sonst deren Standardgröße
  // (in die Bereiche geklemmt käme oft eine Ecke heraus, die der Form nicht steht)
  const passt = groesseBeruehrt && (() => { const n = G.normalisiere(neu); return n.d === cfg.d && n.h === cfg.h; })();
  if (!passt) { neu = { ...neu, d: form.d.std, h: form.h.std }; groesseBeruehrt = false; }
  setze(neu, { grund: 'form' });
}
function waehleOberflaeche(id) {
  const o = oberflaecheVon(id), alt = oberflaecheVon(cfg.oberflaeche);
  if (!o || id === cfg.oberflaeche) return;
  merke();
  // Jeder Regler bedeutet je Oberfläche etwas anderes (48 Falten sind keine 48 Stege, die „Neigung“ des Flechtwerks ist kein Drall):
  // es gilt, was zuletzt bei DIESER Oberfläche eingestellt war, sonst ihr Standard — den ergänzt normalisiere für alles, was hier fehlt
  const neu = { form: cfg.form, d: cfg.d, h: cfg.h, stufen: cfg.stufen, oberflaeche: id, farbe: cfg.farbe, ...(gemerkt.get(id) || {}) };
  // Einzige Ausnahme ist der Drall der gefalteten Oberflächen (gleicher Name, gleicher Bereich): hat ihn jemand verstellt, wandert er
  // mit; steht er auf dem Standard der alten Oberfläche, bekommt die neue ihren eigenen (Lamellen 30°, die anderen gerade).
  // Zu einer schon besuchten Oberfläche wandert er nur, wenn er HIER verstellt wurde — sonst gilt, was dort eingestellt war
  // (ein Blick auf die Düne, die höchstens 20° kann, kürzt den Drall der Rippen nicht).
  const da = alt?.regler?.drall, dn = o.regler?.drall;
  if (da && dn && cfg.drall !== undefined && da.name === dn.name && da.min === dn.min && da.max === dn.max && (drallBewegt || !gemerkt.has(id))) neu.drall = cfg.drall !== da.std ? cfg.drall : dn.std;
  drallBewegt = false;
  setze(neu, { grund: 'oberflaeche' });
}
function merke() {
  const m = {};
  for (const k of REGLER_MUSTER) if (cfg[k] !== undefined) m[k] = cfg[k];
  gemerkt.set(cfg.oberflaeche, m);
}

/* ---------- Regler ---------- */
const EINHEIT = {
  d: (v) => [`${zahl(v, 0)} mm`, `${zahl(v, 0)} Millimeter`], h: (v) => [`${zahl(v, 0)} mm`, `${zahl(v, 0)} Millimeter`],
  tiefe: (v) => [`${zahl(v)} mm`, `${zahl(v)} Millimeter`],
  // „Drall“ und „Neigung“ teilen sich den Regler: 0 ist gerade; die Richtung nur, wo es eine gibt (die Bänder des Flechtwerks
  // kreuzen sich in beide Richtungen — dort ist es schlicht ein Winkel)
  drall: (v, r) => (v === 0 ? ['gerade', `gerade, ohne ${r?.name || 'Drall'}`]
    : [`${zahl(v, 0)}°`, `${zahl(Math.abs(v), 0)} Grad${r && r.min >= 0 ? '' : v < 0 ? ' nach links' : ' nach rechts'}`]),
  // „Dichte“ und „Größe“ sind Stufen ohne Einheit, keine Stückzahl und keine Millimeter — das sagt die Ausgabe dazu
  dichte: (v, r) => (STUFEN_NAMEN.includes(r?.name) ? [`Stufe ${zahl(v, 0)}`, `Stufe ${zahl(v, 0)} von ${zahl(r.max, 0)}`] : [zahl(v, 2), zahl(v, 2)]),
};
const STUFEN_NAMEN = ['Dichte', 'Größe'];
const REGLER_NAME = { d: 'Durchmesser', h: 'Höhe', stufen: 'Stufen', anzahl: 'Anzahl', tiefe: 'Tiefe', drall: 'Drall', dichte: 'Dichte' };
const wertText = (k, v, r) => (EINHEIT[k] ? EINHEIT[k](v, r) : [zahl(v, 2), zahl(v, 2)]);

function zeigeRegler() {
  const b = G.bereiche(cfg);
  const bereich = (k) => (REGLER_GROESSE.includes(k) ? b[k] : b.regler?.[k]);
  for (const k of [...REGLER_GROESSE, ...REGLER_MUSTER]) {
    const el = $(`ls-${k}`), zeile = $(`ls-${k}-zeile`), aus = $(`ls-${k}-wert`), r = bereich(k);
    if (!el || !zeile) continue;
    const da = !!r && cfg[k] !== undefined;
    zeile.hidden = !da;
    if (!da) continue;
    const schritt = r.schritt || 1;
    // Reihenfolge: erst die Grenzen, dann der Wert (sonst klemmt der Browser ihn in den alten Bereich)
    el.min = String(r.min); el.max = String(r.max); el.step = String(schritt); el.value = String(cfg[k]);
    el.disabled = !(r.max > r.min);
    el.style.setProperty('--ls-fuell', `${r.max > r.min ? ((cfg[k] - r.min) / (r.max - r.min)) * 100 : 100}%`);
    const [kurz, lang] = wertText(k, cfg[k], r);
    if (aus) aus.textContent = kurz;
    el.setAttribute('aria-valuetext', el.disabled ? `${lang} (bei dieser Größe fest)` : lang);
    // Beschriftung der Muster-Regler nennt die Oberfläche selbst („Falten“, „Rippen“ …)
    // (fehlt der Name, gilt der allgemeine — sonst bliebe der der vorigen Oberfläche stehen)
    const label = zeile.querySelector('label'), name = r.name || (REGLER_MUSTER.includes(k) ? REGLER_NAME[k] : '');
    if (label && name && label.textContent !== name) label.textContent = name;
    // Hat die Geometrie den Wert nachgezogen (neue Form oder Größe lässt den alten nicht mehr zu), blitzt die Ausgabe kurz auf
    if (aus && nachgezogen.includes(k)) { aus.classList.remove('ls-nachgezogen'); void aus.offsetWidth; aus.classList.add('ls-nachgezogen'); }
  }
}
function verdrahteRegler() {
  for (const k of [...REGLER_GROESSE, ...REGLER_MUSTER]) {
    const el = $(`ls-${k}`);
    if (!el) continue;
    el.addEventListener('input', () => {
      const v = Number(el.value);
      if (!Number.isFinite(v) || v === cfg[k]) return;
      if (k === 'd' || k === 'h') groesseBeruehrt = true;
      setze({ ...cfg, [k]: v }, { grund: 'regler', zieht: true });
    });
    // Losgelassen (oder per Tastatur fertig): jetzt darf auch die Ansage für Screenreader kommen
    el.addEventListener('change', () => sage());
  }
}

/* ---------- Texte ---------- */
function zeigeTexte() {
  const f = formVon(cfg.form), o = oberflaecheVon(cfg.oberflaeche), farbe = farbeVon(cfg.farbe);
  const zus = $('ls-zusammen');
  if (zus) zus.textContent = [f?.name, o?.name, farbe.name].filter(Boolean).join(' · ');
  const hin = $('ls-farbe-hinweis');
  if (hin) { const t = farbHinweis(farbe, o); if (hin.textContent !== t) hin.textContent = t; }
  // Satz der gewählten Form und Oberfläche sichtbar unter den Kacheln — der title der Kachel erreicht weder Handy noch Tastatur
  const offen = o?.familie === 'durchbrochen' ? ' Durch die Öffnungen siehst du auch das Leuchtmittel.' : '';
  for (const [id, satz] of [['ls-form-hinweis', f?.satz], ['ls-oberflaeche-hinweis', o?.satz ? `${o.satz}${offen}` : '']]) {
    const el = $(id), t = satz ? strich(satz) : '';
    if (el && el.textContent !== t) el.textContent = t;
  }
  beschrifteBuehne();
}
/** Beschriftung der 3D-Leinwand: was gerade zu sehen ist (Form, Oberfläche, Farbe, Aufstellung, Licht) — folgt jeder Änderung */
function beschrifteBuehne() {
  const bild = $('ls-buehne')?.querySelector('canvas[role="img"]');
  if (!bild) return;
  const f = formVon(cfg.form), o = oberflaecheVon(cfg.oberflaeche);
  const t = `3D-Ansicht: ${[f?.name, o?.name, farbeVon(cfg.farbe).name].filter(Boolean).join(', ')}, ${modus === 'stehend' ? 'stehend' : 'hängend'}, Licht ${licht ? 'an' : 'aus'}`;
  if (bild.getAttribute('aria-label') !== t) bild.setAttribute('aria-label', t);
}
/** Satz zur Farbe: wie stark sie voraussichtlich leuchtet — eine Einschätzung aus Helligkeit und Finish, kein Messwert */
function farbHinweis(farbe, o) {
  const { stufe } = B.leuchtkraft(farbe.hex, farbe.finish);
  const offen = o?.familie === 'durchbrochen';
  const satz = stufe === 'stark' ? `${farbe.name} lässt viel Licht durch – der ganze Schirm dürfte hell und flächig leuchten.`
    : stufe === 'sanft' ? `${farbe.name} lässt etwas Licht durch – der Schirm dürfte sanft in seiner Farbe glimmen, das meiste Licht fällt aus der Öffnung.`
      : `${farbe.name} lässt kaum Licht durch – der Schirm bleibt dunkel und wirkt über ${offen ? 'die Öffnung und das Schattenspiel seiner Durchbrüche' : 'das Licht, das aus der Öffnung fällt'}.`;
  const metall = farbe.finish === 'metall' ? ' Metallic-Farben schimmern und decken stärker als matte.' : '';
  // Was die Farbe am Kauf ändert — zuerst, weil es eine Tatsache ist und keine Einschätzung
  const kauf = !handel ? '' : farbe.aufAnfrage ? `${farbe.name} gibt es gerade nur auf Anfrage. `
    : `${farbe.aufpreis > 0 ? `${farbe.name} kostet ${euro(farbe.aufpreis)} mehr. ` : ''}${farbe.lieferzeit && farbe.lieferzeit !== handel.lieferzeit ? `Lieferzeit in dieser Farbe: ${farbe.lieferzeit}. ` : ''}`;
  return `${kauf}${satz}${metall} Das ist unsere Einschätzung, keine Messung.`;
}

/* ---------- Ansage für Screenreader ---------- */
// Eigene, unsichtbare Live-Region: höflich und entprellt — sie spricht erst, wenn eine Wahl getroffen bzw. ein Regler losgelassen ist,
// nicht bei jedem Schritt. (Der Farbhinweis #ls-farbe-hinweis ist selbst eine Live-Region; ein Farbwechsel braucht keine zweite Ansage.)
let ansageEl = null, ansageZeit = 0, ansageZusatz = '';
function sage() {
  if (!ansageEl) {
    ansageEl = document.createElement('p');
    ansageEl.className = 'ls-ansage';
    ansageEl.setAttribute('aria-live', 'polite');
    $('ls-zusammen')?.after(ansageEl);
  }
  clearTimeout(ansageZeit);
  ansageZeit = setTimeout(() => {
    const f = formVon(cfg.form), o = oberflaecheVon(cfg.oberflaeche);
    const text = `Dein Schirm: ${f?.name}, ${o?.name}, ${farbeVon(cfg.farbe).name}, Durchmesser ${cfg.d}, Höhe ${cfg.h} Millimeter.${ansageZusatz}${preisAnsage()}`;
    ansageZusatz = '';
    if (ansageEl.textContent !== text) ansageEl.textContent = text;
  }, 900);
}

/* ---------- Maße, Gewicht, Druck-Check ---------- */
const masseText = () => `Ø ${cfg.d} × ${cfg.h} mm`;
function zeigeInfo() {
  const masse = $('ls-masse'), check = $('ls-check'), K = G.KENNWERTE || {};
  if (masse) {
    const teile = [masseText()];
    if (info && Number.isFinite(info.oeffnungD) && Math.abs(info.oeffnungD - cfg.d) > 4) teile.push(`Öffnung Ø ${zahl(info.oeffnungD, 0)} mm`);
    if (info && Number.isFinite(info.gewichtG) && info.gewichtG > 0) teile.push(`ca. ${zahl(info.gewichtG < 100 ? Math.round(info.gewichtG / 5) * 5 : Math.round(info.gewichtG / 10) * 10, 0)} g`);
    masse.textContent = teile.map((t) => t.replace(/ /g, ' ')).join(' · ');   // umbrechen nur zwischen den Angaben, nie vor „mm“ oder „g“
  }
  const tiefeZeile = $('ls-tiefe-zeile');
  let tiefeHinweis = tiefeZeile?.querySelector('.ls-regler-hinweis');
  // Begrenzte Tiefe: info.tiefeBegrenzt nennt den wirksamen Wert (oder ist nur „wahr“ — dann steht er in info.tiefe)
  const wirksam = info && info.tiefeBegrenzt ? (typeof info.tiefeBegrenzt === 'number' ? info.tiefeBegrenzt : info.tiefe) : null;
  const begrenzt = Number.isFinite(wirksam) && cfg.tiefe !== undefined && wirksam < cfg.tiefe - 0.05 && infoKode === formKode(cfg);
  if (tiefeZeile) {
    if (begrenzt && !tiefeHinweis) { tiefeHinweis = document.createElement('p'); tiefeHinweis.className = 'ls-regler-hinweis'; tiefeZeile.append(tiefeHinweis); }
    // Beim Relief gilt der kleinere Wert nur an den schrägen Stellen der Form (so sagt es auch der Hinweis im Druck-Check); Zahl gerundet wie dort
    const schraeg = oberflaecheVon(cfg.oberflaeche)?.familie === 'relief';
    if (tiefeHinweis) tiefeHinweis.textContent = begrenzt ? `${schraeg ? 'An den schrägen Stellen wirksam:' : 'Wirksam sind hier'} ${zahl(wirksam, 2)} mm – warum, steht unten im Druck-Check.` : '';
  }
  if (!check) return;
  if (!info) { check.textContent = ''; check.removeAttribute('data-zustand'); return; }
  const punkte = [];
  if (Number.isFinite(info.ueberhangGrad)) punkte.push(`Berechneter Überhang höchstens etwa ${zahl(info.ueberhangGrad, 0)}°${K.UEBERHANG_MAX ? ` (Grenze ${K.UEBERHANG_MAX}°)` : ''}`);
  if (K.LOCH_D) punkte.push(`Ring mit ${zahl(K.LOCH_D)}-mm-Loch für E27-Fassungen mit Außengewinde und Schraubring`);
  // Hinweise des Geometrie-Moduls gehen vor; eigene Sätze nur, wo es zum selben Punkt nichts sagt (sonst stünde es doppelt da)
  // „Drall hier 10° statt 10°“ (der Kern rundet den gebauten Drall auf 5°) wäre ein Widerspruch in sich — solch einen Satz lassen wir weg
  const merk = [...new Set((Array.isArray(info.hinweise) ? info.hinweise : []).filter((h) => typeof h === 'string' && h.trim() && !/Drall hier (\d+)° statt \1°/.test(h)).map((h) => strich(h.trim())))];
  if (begrenzt && !merk.some((h) => /tiefe|relief/i.test(h))) punkte.push(`Tiefe des Musters auf ${zahl(wirksam, 2)} mm begrenzt`);
  if (info.leuchtmittelSchautHeraus && !merk.some((h) => /leuchtmittel/i.test(h))) merk.push('Der Schirm ist kürzer als ein übliches Leuchtmittel – es schaut aus der Öffnung ein Stück heraus.');
  const gut = info.druckbar !== false;   // eine Aussage über die Geometrie, kein Ergebnis vom Drucker
  check.dataset.zustand = gut ? 'gut' : 'hinweis';
  const html = `<strong class="ls-check-titel">${gut ? 'Ohne Stützen druckbar' : 'Diese Einstellung können wir nicht drucken'}</strong>`
    + `<ul>${punkte.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`
    + (merk.length ? `<ul class="ls-check-merk">${merk.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '');
  if (check.innerHTML !== html) check.innerHTML = html;
}

/* ---------- Zustand setzen ---------- */
function zeigeAlles() {
  druecke($('ls-formen'), 'form', cfg.form);
  druecke($('ls-oberflaechen'), 'oberflaeche', cfg.oberflaeche);
  druecke($('ls-farben'), 'farbe', cfg.farbe);
  zeigeRegler();
  zeigeTexte();
  zeigeInfo();
  zeigeKauf();
  zeigeBilder();
  zeigeIdeenWahl();
}
/**
 * Neue Konfiguration übernehmen. zieht = ein Regler wird gerade gezogen (dann: nur Billiges sofort, Netz entprellt, keine Ansage).
 */
function setze(neu, { grund = '', zieht = false } = {}) {
  const vorher = cfg;
  if (grund === 'regler' && vorher && neu.drall !== vorher.drall) drallBewegt = true;
  cfg = gueltig(neu);
  if (korbMeldung && vorher && G.kodiere(vorher) !== G.kodiere(cfg)) melde('');   // „liegt im Warenkorb“ galt dem vorigen Schirm
  // Welche Regler hat die Geometrie nachgezogen? Nur bei Form- und Größenwechsel — dort ändert sich ein Wert, den niemand angefasst hat
  // (der gezogene Regler selbst zählt nicht; beim Wechsel der Oberfläche und bei einer Idee sind ohnehin alle Werte neu)
  nachgezogen = vorher && (grund === 'form' || grund === 'regler')
    ? [...REGLER_GROESSE, ...REGLER_MUSTER].filter((k) => neu[k] !== undefined && cfg[k] !== undefined && neu[k] !== cfg[k] && document.activeElement?.id !== `ls-${k}` && neu[k] === vorher[k])
    : [];
  if (nachgezogen.length) {
    const b = G.bereiche(cfg);
    ansageZusatz = ` Angepasst: ${nachgezogen.map((k) => `${(REGLER_GROESSE.includes(k) ? b[k] : b.regler?.[k])?.name || REGLER_NAME[k]} ${wertText(k, cfg[k], b.regler?.[k])[1]}`).join(', ')}.`;
  }
  zeigeAlles();
  schreibeAdresse();
  if (!vorher || formKode(vorher) !== formKode(cfg)) planeNetz(zieht);
  else if (vorher.farbe !== cfg.farbe) zeigeNetz();
  if (!zieht && grund !== 'farbe') sage();
}

/* ---------- Licht, Aufstellung ---------- */
function setzeLicht(an, { start = false } = {}) {
  licht = !!an;
  $('ls-licht')?.setAttribute('aria-pressed', String(licht));
  const rahmen = document.querySelector('.ls-buehne-rahmen');
  if (rahmen) { if (licht) rahmen.dataset.licht = 'an'; else delete rahmen.dataset.licht; }
  zeigeErsatz();
  if (!start) schreibeAdresse();                                             // „&l=an“ wandert wie „&m=stehend“ mit
  beschrifteBuehne();
  try { buehne?.licht(licht); } catch (e) { buehneFehler(e); }
}
function setzeModus(m) {
  modus = m === 'stehend' ? 'stehend' : 'haengend';
  druecke($('ls-modus'), 'modus', modus);
  zeigeErsatz();
  schreibeAdresse();
  beschrifteBuehne();
  try { buehne?.modus(modus); } catch (e) { buehneFehler(e); }
}

/* ---------- Preis, Menge, Warenkorb ---------- */
// Nur mit #ls-daten.kauf = { werte, lieferzeit } (Produkt „lampe“ an) — sonst bleibt die Seite ohne Preis und ohne Warenkorb.
// Der Preis hängt allein an der Konfiguration (lampenPreis, dieselbe Rechnung wie im Warenkorb und im Server) und steht deshalb bei jeder
// Reglerstufe sofort da; auf das Netz wartet nur der Knopf (Druck-Check). Die Position liegt im selben Speicher wie der Warenkorb der
// Startseite (js/korb-speicher.js) — cart.js mit Preisen, Konto und Kasse lädt diese Seite nicht.
let handel = null;
let stueck = 1;                  // gewählte Menge
const EURO = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const euro = (v) => EURO.format(v);
const cent = (v) => Math.round(v * 100) / 100;
function liesKauf(daten) {
  const k = daten?.kauf;
  handel = k && typeof k === 'object' && k.werte && typeof k.werte === 'object' ? { werte: k.werte, lieferzeit: typeof k.lieferzeit === 'string' ? k.lieferzeit : '' } : null;
}
/** Preis eines Schirms samt Farbaufpreis in € — null ohne Kauf, bei einer Farbe auf Anfrage und wenn sich nichts rechnen lässt */
function stueckpreis(c) {
  const farbe = farbeVon(c.farbe), grund = handel && !farbe.aufAnfrage ? lampenPreis(c, handel.werte) : null;
  return grund === null ? null : cent(grund + (Number(farbe.aufpreis) || 0));
}
/** Dieselbe Form in der günstigsten Farbe, die sich gleich bestellen lässt — null, wenn es keine gibt */
function preisAndereFarbe(c) {
  const alle = farben.filter((f) => !f.aufAnfrage).map((f) => stueckpreis({ ...c, farbe: f.id })).filter((p) => p !== null);
  return alle.length ? Math.min(...alle) : null;
}
const preisAnsage = () => { const p = handel ? stueckpreis(cfg) : null; return p === null ? '' : ` Preis ${euro(p)}.`; };
/** Warum der Schirm gerade nicht in den Warenkorb kann → { text, wartet? } oder null (geht) */
function kaufSperre() {
  const kode = formKode(cfg);
  if (!kannBauen() || fehlerKode === kode || stueckpreis(cfg) === null) return { text: 'Diesen Schirm konnten wir nicht berechnen. Ändere eine Einstellung oder lade die Seite neu.' };
  if (!info || infoKode !== kode) return { text: 'Einen Moment – wir rechnen noch nach, ob sich dein Schirm drucken lässt.', wartet: true };
  if (info.druckbar === false) return { text: 'So können wir den Schirm nicht drucken. Warum, steht oben im Druck-Check.' };
  return null;
}
let grundZeit = 0;
/** Text unter dem Knopf. Aufs Rechnen weist er erst hin, wenn es länger dauert — beim Ziehen am Regler soll nichts flackern */
function zeigeGrund(text, spaeter) {
  const el = $('ls-kauf-grund');
  if (!el) return;
  if (!spaeter) { clearTimeout(grundZeit); grundZeit = 0; if (el.textContent !== text) el.textContent = text; }
  else if (!grundZeit && el.textContent !== text) grundZeit = setTimeout(() => { grundZeit = 0; zeigeGrund(kaufSperre()?.text || '', false); }, 700);
}
function zeigeKauf() {
  if (!handel) return;
  const farbe = farbeVon(cfg.farbe), preis = stueckpreis(cfg), anfrage = farbe.aufAnfrage === true;
  const setze = (id, text) => { const el = $(id); if (el && el.textContent !== text) el.textContent = text; };
  setze('ls-preis-wert', anfrage ? 'Preis auf Anfrage' : preis === null ? '–' : euro(preis));
  setze('ls-preis-zusatz', anfrage ? `${farbe.name} drucken wir gerade nur nach Absprache.${farben.some((f) => !f.aufAnfrage) ? ' Farben ohne den Hinweis „auf Anfrage“ kannst du direkt bestellen.' : ''}` : preis === null ? ''
    : farbe.aufpreis > 0 ? `inklusive ${euro(farbe.aufpreis)} Aufpreis für ${farbe.name}` : '');
  // Summe neben dem Preis: eine eigene Zeile schöbe beim Tippen auf „+“ die Knöpfe unter dem Finger weg
  setze('ls-preis-summe', !anfrage && preis !== null && stueck > 1 ? `${stueck} Stück: ${euro(cent(preis * stueck))}` : '');
  if ($('ls-preis-klein')) $('ls-preis-klein').hidden = anfrage;
  const zeit = farbe.lieferzeit || handel.lieferzeit;
  setze('ls-lieferzeit', zeit);
  const zeile = $('ls-lieferzeit')?.parentElement;
  if (zeile) zeile.hidden = anfrage || !zeit;
  // Farbe auf Anfrage: „Farbe anfragen“ an der Stelle des Kaufknopfs
  const knopf = $('ls-kaufen');
  for (const [id, zu] of [['ls-kaufen', anfrage], ['ls-mengenwahl', anfrage], ['ls-anfragen', !anfrage]]) if ($(id)) $(id).hidden = zu;
  const sperre = anfrage ? null : kaufSperre();
  if (knopf) { if (sperre) knopf.setAttribute('aria-disabled', 'true'); else knopf.removeAttribute('aria-disabled'); }
  if (!sperre && sperrMeldung) melde('');   // „wir rechnen noch nach“ ist überholt
  zeigeGrund(sperre?.text || '', !!sperre?.wartet);
}
function setzeMenge(n) {
  stueck = menge(n);
  const feld = $('ls-menge');
  if (feld && feld.value !== String(stueck)) feld.value = String(stueck);
  if ($('ls-weniger')) $('ls-weniger').disabled = stueck <= 1;
  if ($('ls-mehr')) $('ls-mehr').disabled = stueck >= MAX_MENGE;
  zeigeKauf();
}
/** Bild der Position (260 px wie bei den Vasen, JPEG als Data-URL): aus der 3D-Bühne, ohne sie aus der Zeichnung; '' wenn beides nicht geht */
async function korbBild() {
  const px = 260, art = 'image/jpeg', guete = 0.82;
  if (buehne && buehneZeigt) {
    try {
      const blob = await buehne.foto({ breite: px, hoehe: px, ansicht: 'standard', typ: art, qualitaet: guete });
      return await new Promise((gut, schlecht) => { const l = new FileReader(); l.onload = () => gut(String(l.result)); l.onerror = () => schlecht(l.error); l.readAsDataURL(blob); });
    } catch (e) { console.info('[lampen] Bild aus der 3D-Ansicht:', e?.message || e); }
  }
  try {
    const f = farbeVon(cfg.farbe);
    const svg = B.ersatzBild({ punkte: G.profil(cfg, 64), cfg, familie: oberflaecheVon(cfg.oberflaeche)?.familie, hex: f.hex, finish: f.finish, licht, modus, kennung: 'korb', lampeBis: lampenEnde() })
      .replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" `);
    const bild = new Image(px, px);
    bild.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    await bild.decode();
    const c = document.createElement('canvas'), cx = c.getContext('2d');
    c.width = c.height = px;
    cx.fillStyle = licht ? '#231b15' : '#f1ece3';                                // wie der Rahmen der Bühne (JPEG kennt keine Transparenz)
    cx.fillRect(0, 0, px, px);
    cx.drawImage(bild, 0, 0, px, px);
    return c.toDataURL(art, guete);
  } catch { return ''; }
}
const FINISH_NAME = { glanz: 'glänzend', metall: 'metallic' };   // Zusatz am Farbnamen wie bei den Vasen
function inDenWarenkorb() {
  if (!handel || !$('ls-kaufen')) return;
  const sperre = farbeVon(cfg.farbe).aufAnfrage ? { text: 'Diese Farbe gibt es gerade nur auf Anfrage.' } : kaufSperre();
  if (sperre) { melde(sperre.text); sperrMeldung = true; return; }
  const farbe = farbeVon(cfg.farbe), config = G.normalisiere(cfg), anzahl = stueck;
  const colorName = FINISH_NAME[farbe.finish] ? `${farbe.name} (${FINISH_NAME[farbe.finish]})` : farbe.name;
  const korb = korbLesen(), sig = zeilenSig(config, colorName), schon = korb.find((it) => it.sig === sig)?.qty || 0;
  const da = korbDazu(korb, { sig, product: 'lampe', config, color: config.farbe, colorName, colorHex: farbe.hex, thumb: '', code: null, saucer: false, qty: anzahl });
  if (!da) { melde(KORB_VOLL, { fehler: true, bleibt: true }); return; }
  if (!korbSchreiben(korb)) { melde(KORB_GESPERRT, { fehler: true, bleibt: true }); return; }
  zeigeKorb();
  melde(schon + anzahl > MAX_MENGE ? `Mehr als ${MAX_MENGE} Stück von einem Schirm gehen nicht – so viele liegen jetzt im Warenkorb.`
    : schon ? `Im Warenkorb – jetzt ${da.zeile.qty} Stück von diesem Schirm.` : anzahl > 1 ? `Im Warenkorb – ${anzahl} Stück von diesem Schirm.` : 'Dein Schirm liegt im Warenkorb.',
  { bleibt: true, ziel: ['Zum Warenkorb', '/#warenkorb'] });
  korbMeldung = true;
  setzeMenge(1);
  if (!da.zeile.thumb) bildNachreichen(sig);
}
/** Das Bild braucht auf langsamen Geräten einen Moment: Die Position liegt schon, das Bild kommt dazu (wer vorher geht, sieht im Warenkorb die Farbe) */
async function bildNachreichen(sig) {
  const thumb = await korbBild();
  const korb = korbLesen(), it = korb.find((z) => z.sig === sig);
  if (thumb && it && !it.thumb) { it.thumb = thumb; korbSchreiben(korb); }
}
/** Link zum Warenkorb unten rechts: da, solange etwas darin liegt (auch von der Startseite oder aus einem anderen Tab) */
function zeigeKorb() {
  const el = $('ls-korb'), n = korbStueck(korbLesen());
  if (!el) return;
  el.hidden = !n;
  if ($('ls-korb-zahl')) $('ls-korb-zahl').textContent = n ? String(n) : '';
  el.setAttribute('aria-label', `Zum Warenkorb, ${n} Stück`);
}
function verdrahteKauf() {
  if (!handel) return;
  const feld = $('ls-menge');
  $('ls-weniger')?.addEventListener('click', () => setzeMenge(stueck - 1));
  $('ls-mehr')?.addEventListener('click', () => setzeMenge(stueck + 1));
  // Beim Tippen zählt nur eine gültige Zahl; leer oder daneben gilt erst beim Verlassen des Felds (dann die nächste erlaubte)
  feld?.addEventListener('input', () => { const n = Number(feld.value); if (Number.isInteger(n) && n >= 1 && n <= MAX_MENGE) setzeMenge(n); });
  feld?.addEventListener('change', () => setzeMenge(feld.value));
  $('ls-kaufen')?.addEventListener('click', inDenWarenkorb);
  addEventListener('pageshow', zeigeKorb);
  addEventListener('storage', (e) => { if (e.key === KORB_KEY || e.key === null) zeigeKorb(); });
  setzeMenge(1);
  zeigeKorb();
}

/* ---------- Link teilen, Anfrage ---------- */
let meldungZeit = 0, korbMeldung = false, sperrMeldung = false;   // korbMeldung: gerade steht „liegt im Warenkorb“ da; sperrMeldung: warum der Knopf gesperrt ist
/** Rückmeldung unter den Knöpfen; ziel = [Text, Adresse] hängt einen Link an */
function melde(text, { fehler = false, bleibt = false, ziel = null } = {}) {
  const el = $('ls-meldung');
  if (!el) return;
  clearTimeout(meldungZeit);
  korbMeldung = sperrMeldung = false;
  el.textContent = text;
  if (ziel) {
    const a = document.createElement('a');
    [a.textContent, a.href] = ziel;
    el.append(' ', a);
  }
  if (fehler) el.dataset.art = 'fehler'; else delete el.dataset.art;
  if (text && !bleibt) meldungZeit = setTimeout(() => { el.textContent = ''; }, 6000);
}
const zusammenfassung = () => `${$('ls-zusammen')?.textContent || ''} · ${masseText()}${modus === 'stehend' ? ' · stehend' : ''}`;
async function teile() {
  const url = link();
  $('ls-link-feld')?.remove();
  if (typeof navigator.share === 'function') {
    try { await navigator.share({ title: 'Mein Lampenschirm von formsam', text: zusammenfassung(), url }); melde(''); return; } catch (e) {
      if (e?.name === 'AbortError') return;                                  // abgebrochen: nichts melden
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    melde('Link kopiert – er öffnet genau diesen Schirm.');
  } catch {
    // Weder Teilen noch Zwischenablage (z. B. ohne https): Feld zum Kopieren zeigen und markieren
    const feld = document.createElement('input');
    feld.type = 'text'; feld.readOnly = true; feld.id = 'ls-link-feld'; feld.className = 'ls-link-feld'; feld.value = url;
    feld.setAttribute('aria-label', 'Link zu diesem Schirm');
    $('ls-meldung')?.before(feld);
    feld.focus(); feld.select();
    melde('Der Link ist markiert – du kannst ihn jetzt kopieren.', { bleibt: true });
  }
}

/* ---------- Gezeichnete Bilder: Maßskizze und Ersatzvorschau ---------- */
let massEl = null, ersatzEl = null, punkte = null;
function zeigeBilder() {
  punkte = G.profil(cfg, 64);
  if (!massEl) {
    const titel = $('ls-t-groesse');
    if (titel) { massEl = document.createElement('div'); massEl.className = 'ls-mass-rahmen'; titel.after(massEl); }
  }
  const K = G.KENNWERTE || {};
  if (massEl) {
    massEl.innerHTML = B.massSkizze({ punkte, d: cfg.d, h: cfg.h, lampeBis: lampenEnde(), lampeD: K.LEUCHTMITTEL?.d || 60, fassungRagt: K.FASSUNG_RAGT || 45 });
  }
  zeigeErsatz();
}
const lampenEnde = () => { const K = G.KENNWERTE || {}; return (K.FASSUNG_RAGT || 45) + (K.LEUCHTMITTEL?.l || 110); };
/**
 * Ersatzvorschau: der Schirm als Zeichnung im Rahmen der Bühne. Sie steht sofort da, folgt beim Ziehen jedem Schritt und bleibt,
 * solange die 3D-Bühne noch nichts zeigt — also auch dann, wenn es die Bühne, WebGL oder baueSchirm (noch) nicht gibt.
 */
function zeigeErsatz() {
  if (buehneZeigt || !punkte) return;
  if (!ersatzEl) {
    const rahmen = document.querySelector('.ls-buehne-rahmen');
    if (!rahmen) return;
    ersatzEl = document.createElement('div');
    ersatzEl.className = 'ls-ersatz-rahmen';
    ersatzEl.setAttribute('aria-hidden', 'true');
    // Als Geschwister NACH dem Behälter der Bühne: die Bühne darf ihren Behälter leeren, die Zeichnung liegt darüber, bis sie weicht
    $('ls-buehne').after(ersatzEl);
  }
  const f = farbeVon(cfg.farbe);
  ersatzEl.innerHTML = B.ersatzBild({ punkte, cfg, familie: oberflaecheVon(cfg.oberflaeche)?.familie, hex: f.hex, finish: f.finish, licht, modus, lampeBis: lampenEnde() });
}

/* ---------- Dreiecksnetz: Web Worker, immer nur das Neueste ---------- */
let netz = null;                 // zuletzt gebautes Netz (Vorschau-Qualität) — gehört zu infoKode
let arbeiter = null, arbeiterAus = false, arbeiterWache = 0, arbeiterBereit = false;
// Wache über den Worker (ms): bis er sich nach dem Laden meldet, danach je Auftrag. Ein gesunder Bau dauert Bruchteile einer
// Sekunde – bleibt die Antwort aus, rechnet die Seite selbst weiter, statt lange „3D-Ansicht lädt …“ zu zeigen.
const WACHE_START = 8000, WACHE_BAU = 6000;
let wacheGestellt = 0;
const bewache = () => {
  clearTimeout(arbeiterWache);
  const frist = arbeiterBereit ? WACHE_BAU : WACHE_START;
  wacheGestellt = Date.now();
  arbeiterWache = setTimeout(() => {
    // Der Wecker kann zu spät klingeln, ohne dass der Worker hängt: Tab im Hintergrund (Zeitgeber gedrosselt) oder Rechner im
    // Ruhezustand. Dann neu stellen statt den gesunden Worker abzuschalten — die Antwort kommt gleich danach.
    if (document.hidden || Date.now() - wacheGestellt > frist + 1500) { bewache(); return; }
    // Auch pünktlich kann die Antwort schon bereitliegen, wenn die Seite bis eben selbst beschäftigt war (erste Bilder der 3D-Ansicht):
    // eine kurze Nachfrist lässt sie zuerst an die Reihe. Erst wenn derselbe Auftrag danach noch offen ist, übernimmt die Seite.
    const nr = laeuft?.nr;
    arbeiterWache = setTimeout(() => { if (laeuft && laeuft.nr === nr) ohneArbeiter(); }, 300);
  }, frist);
};
let laeuft = null, wartet = null, auftragNr = 0, netzZeit = 0;
const kannBauen = () => typeof G.baueSchirm === 'function';

// Anstoß: Chrome lässt einen frisch gestarteten Modul-Worker gelegentlich hängen, bis ein zweiter angelegt wird (im Prüflauf bei
// etwa jedem vierten Seitenaufruf gemessen: der erste meldete sich auch nach 30 s nicht, ein zweiter nach 20 ms – und mit ihm der
// erste). Meldet sich der Worker nicht binnen ANSTOSS ms, startet deshalb ein zweiter daneben (höchstens zweimal); wer sich zuerst
// meldet, rechnet, der andere wird beendet. Erst wenn sich bis WACHE_START keiner meldet, rechnet die Seite selbst.
const ANSTOSS = 2500;
let arbeiterErsatz = null, anstossZeit = 0, anstoesse = 0;
const beende = (w) => { try { w?.terminate(); } catch { /* schon weg */ } };
function neuerArbeiter() {
  const w = new Worker(new URL('./schirm-arbeiter.js', import.meta.url), { type: 'module' });
  w.onmessage = (e) => {
    const m = e.data || {};
    if (m.bereit) {
      if (arbeiterAus || arbeiterBereit) { if (w !== arbeiter) beende(w); return; }   // der andere war schneller (oder die Seite rechnet schon selbst)
      if (!m.kann) { ohneArbeiter(); return; }
      clearTimeout(anstossZeit);
      if (w !== arbeiter) {                                                    // der zweite hat sich zuerst gemeldet: er übernimmt, samt offenem Auftrag
        beende(arbeiter);
        arbeiter = w;
        if (laeuft) w.postMessage({ nr: laeuft.nr, art: 'netz', cfg: laeuft.cfg, qualitaet: 'vorschau' });
      } else beende(arbeiterErsatz);
      arbeiterErsatz = null;
      arbeiterBereit = true;
      if (laeuft) bewache();                                                   // geladen: ab jetzt gilt die kürzere Frist je Auftrag
      return;
    }
    if (w !== arbeiter || !laeuft || m.nr !== laeuft.nr) return;
    clearTimeout(arbeiterWache);
    const auftrag = laeuft;
    laeuft = null;
    if (m.ok) nimmNetz(m.netz, auftrag.kode);
    else netzFehler(auftrag.kode, m.fehler);
    weiter();
  };
  w.onerror = (e) => {
    e.preventDefault?.();
    if (w === arbeiter) ohneArbeiter();
    else if (w === arbeiterErsatz) arbeiterErsatz = null;
  };
  return w;
}
function anstoss() {
  if (arbeiterBereit || arbeiterAus || !arbeiter) return;
  beende(arbeiterErsatz);
  try { arbeiterErsatz = neuerArbeiter(); } catch { arbeiterErsatz = null; }
  if (++anstoesse < 2) anstossZeit = setTimeout(anstoss, ANSTOSS);
}
function starteArbeiter() {
  if (arbeiter || arbeiterAus) return arbeiter;
  try {
    arbeiter = neuerArbeiter();
    anstossZeit = setTimeout(anstoss, ANSTOSS);
  } catch { ohneArbeiter(); }
  return arbeiter;
}
/** Worker geht nicht (alter Browser, Ladefehler): ab jetzt auf der Seite selbst rechnen, dafür stärker entprellt */
function ohneArbeiter() {
  clearTimeout(arbeiterWache); clearTimeout(anstossZeit);
  beende(arbeiter); beende(arbeiterErsatz);
  arbeiter = arbeiterErsatz = null; arbeiterAus = true;
  const offen = wartet || laeuft;
  laeuft = wartet = null;
  if (offen) planeNetz(false);
}
function weiter() {
  if (laeuft || !wartet || !arbeiter) return;
  laeuft = wartet; wartet = null;
  arbeiter.postMessage({ nr: laeuft.nr, art: 'netz', cfg: laeuft.cfg, qualitaet: 'vorschau' });
  bewache();                                                                 // hängt er, übernimmt die Seite
}
/** Neubau anstoßen. zieht = Regler in Bewegung: der Worker bekommt dann erst nach einer kurzen Pause den nächsten Auftrag */
function planeNetz(zieht) {
  if (!kannBauen()) return;
  const auftrag = { nr: ++auftragNr, cfg: { ...cfg }, kode: formKode(cfg) };
  if (!arbeiterAus && starteArbeiter()) {
    wartet = auftrag;                                                        // ein älterer wartender Auftrag ist damit überholt
    // Beim Ziehen höchstens alle 40 ms ein Auftrag — gedrosselt, nicht entprellt: der Wecker wird NICHT bei jedem Schritt neu gestellt
    // (sonst bekäme der Worker bei zügigem Ziehen gar nichts, bis die Hand ruht). Läuft schon ein Bau, schickt dessen Antwort den neuesten.
    if (!zieht) { clearTimeout(netzZeit); netzZeit = 0; weiter(); }
    else if (!netzZeit) netzZeit = setTimeout(() => { netzZeit = 0; weiter(); }, 40);
    return;
  }
  clearTimeout(netzZeit);
  // Ohne Worker: erst rechnen, wenn kurz Ruhe ist (der Bau hält die Seite solange an)
  netzZeit = setTimeout(() => {
    try { nimmNetz(G.baueSchirm(auftrag.cfg, { qualitaet: 'vorschau' }), auftrag.kode); } catch (e) { netzFehler(auftrag.kode, e?.message || e); }
  }, zieht ? 160 : 20);
}
function netzFehler(kode, grund) {
  console.info('[lampen] Schirm ließ sich nicht bauen:', grund);
  fehlerKode = kode;
  zeigeKauf();
}
function nimmNetz(neu, kode) {
  if (!neu || !neu.pos || !neu.idx) { netzFehler(kode, 'leeres Netz'); return; }
  netz = neu; info = neu.info || null; infoKode = kode; fehlerKode = '';
  zeigeInfo();
  zeigeKauf();
  zeigeNetz();
}

/* ---------- 3D-Bühne ---------- */
let buehne = null, buehneStand = 'aus', buehneZeigt = false;     // Stand: 'aus' | 'laedt' | 'da' | 'fehlt'
const status = (text) => { const el = $('ls-buehne-status'); if (el && el.textContent !== text) el.textContent = text; };

function zeigeNetz() {
  if (!buehne || !netz) return;
  const f = farbeVon(cfg.farbe);
  try {
    buehne.zeige(netz, { hex: f.hex, finish: f.finish });
    if (!buehneZeigt) {
      // Erstes Bild der Bühne: die Zeichnung blendet aus (und wird danach nicht mehr nachgeführt)
      buehneZeigt = true;
      status('');
      Promise.resolve(buehne.bereit).catch(() => {}).then(() => requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!buehneZeigt || !ersatzEl) return;
        ersatzEl.classList.add('ls-ersatz-weg');
        setTimeout(() => { if (buehneZeigt && ersatzEl) ersatzEl.hidden = true; }, 450);
      })));
    }
  } catch (e) { buehneFehler(e); }
}
/** Die Bühne hat geworfen: abräumen und bei der Zeichnung bleiben */
function buehneFehler(e) {
  console.info('[lampen] 3D-Ansicht abgeschaltet:', e?.message || e);
  try { buehne?.entsorgen?.(); } catch { /* egal */ }
  buehne = null; buehneStand = 'fehlt'; buehneZeigt = false;
  status('');
  const el = $('ls-buehne');
  if (el) el.textContent = '';
  if (ersatzEl) { ersatzEl.hidden = false; ersatzEl.classList.remove('ls-ersatz-weg'); }
  zeigeErsatz();
}
async function ladeBuehne() {
  if (buehneStand !== 'aus' || !kannBauen()) return;                         // ohne Netz hätte die Bühne nichts zu zeigen
  buehneStand = 'laedt';
  const el = $('ls-buehne');
  if (!el) { buehneStand = 'fehlt'; return; }
  status('3D-Ansicht lädt …');
  try {
    const M = await import('./lampen-3d.js');
    if (typeof M.erzeugeBuehne !== 'function') throw new Error('erzeugeBuehne fehlt');
    // schwache Geräte: ohne Schattenkarten (alles andere bleibt gleich)
    const schwach = navigator.connection?.saveData === true || (navigator.deviceMemory || 8) <= 2 || (navigator.hardwareConcurrency || 8) <= 2;
    const b = await M.erzeugeBuehne(el, { vereinfacht: schwach });
    if (!b || typeof b.zeige !== 'function') throw new Error('Bühne ohne zeige()');
    buehne = b; buehneStand = 'da';
    beschrifteBuehne();
    b.licht?.(licht);
    b.modus?.(modus);
    if (netz) zeigeNetz(); else if (!kannBauen()) status('');
    if ('ResizeObserver' in window) new ResizeObserver(() => { try { buehne?.groesseGeaendert?.(); } catch { /* egal */ } }).observe(el);
  } catch (e) {
    buehne = null;
    buehneFehler(e);
  }
}
/** three.js erst laden, wenn der Konfigurator in Sicht kommt oder bedient wird */
function wacheBuehne() {
  const wurzel = $('ls-konfigurator');
  if (!wurzel) return;
  const los = () => { beobachter?.disconnect(); wurzel.removeEventListener('pointerdown', los); wurzel.removeEventListener('focusin', los); ladeBuehne(); };
  const beobachter = 'IntersectionObserver' in window ? new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) los(); }, { rootMargin: '200px 0px' }) : null;
  if (!beobachter) { los(); return; }
  beobachter.observe(wurzel);
  wurzel.addEventListener('pointerdown', los, { passive: true });
  wurzel.addEventListener('focusin', los);
}

/* ---------- STL laden ---------- */
const dateiName = () => `formsam-schirm_${G.kodiere(cfg).replace(/\./g, '_')}.stl`;
/** Druck-Qualität in einem eigenen Worker rechnen (dauert länger als die Vorschau) → ArrayBuffer */
function rechneStl(c, name) {
  return new Promise((gut, schlecht) => {
    let w = null;
    const selbst = () => {
      // Ohne Worker: einen Moment warten, damit „wird gerechnet“ zu sehen ist, dann auf der Seite rechnen
      setTimeout(() => {
        try { const b = G.stlBinaer(G.baueSchirm(c, { qualitaet: 'druck' }), name); gut(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); } catch (e) { schlecht(e); }
      }, 60);
    };
    try { w = new Worker(new URL('./schirm-arbeiter.js', import.meta.url), { type: 'module' }); } catch { selbst(); return; }
    const zeit = setTimeout(() => { w.terminate(); schlecht(new Error('Zeit abgelaufen')); }, 120000);
    // Meldet sich der Worker nach dem Start gar nicht (siehe „Anstoß“ oben), rechnet die Seite nach 5 s selbst
    const start = setTimeout(() => { clearTimeout(zeit); w.onmessage = w.onerror = null; w.terminate(); selbst(); }, 5000);
    w.onmessage = (e) => {
      const m = e.data || {};
      clearTimeout(start);
      if (m.bereit) { w.postMessage({ nr: 1, art: 'stl', cfg: c, name }); return; }
      clearTimeout(zeit); w.terminate();
      if (m.ok && m.stl) gut(m.stl); else schlecht(new Error(m.fehler || 'unbekannt'));
    };
    w.onerror = (e) => { e.preventDefault?.(); clearTimeout(zeit); clearTimeout(start); w.terminate(); selbst(); };
  });
}
async function ladeStl() {
  const knopf = $('ls-stl');
  if (!knopf || knopf.getAttribute('aria-busy') === 'true') return;
  const name = dateiName(), text = knopf.textContent;
  knopf.setAttribute('aria-busy', 'true');
  knopf.textContent = 'Wird gerechnet …';
  melde('Wir rechnen die Druckdatei – das dauert einen Moment.', { bleibt: true });
  try {
    const puffer = await rechneStl({ ...cfg }, name);
    const url = URL.createObjectURL(new Blob([puffer], { type: 'model/stl' }));
    const a = document.createElement('a');
    a.href = url; a.download = name; a.hidden = true;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    melde(`Gespeichert als ${name} (${zahl(puffer.byteLength / 1048576)} MB).`);
  } catch (e) {
    console.info('[lampen] STL:', e?.message || e);
    melde('Die Druckdatei ließ sich gerade nicht erzeugen. Versuch es bitte noch einmal.', { fehler: true });
  } finally {
    knopf.removeAttribute('aria-busy');
    knopf.textContent = text;
  }
}

/* ---------- Ideen (Inspiration) ---------- */
let ideen = [];
function baueIdeen(daten) {
  const el = $('ls-inspiration'), abschnitt = $('ls-ideen');
  // Lampen – Farben: Eine Idee erscheint nur, wenn der Shop ihre Farbe führt (aktiv und in der Kurzform tragbar). Sonst zeigte ihr Bild
  // einen anderen Schirm als den, der beim Klick lädt (die Farbe würde ersetzt) — die Karte fällt weg, statt falsch zu werben.
  ideen = (Array.isArray(G.INSPIRATIONEN) ? G.INSPIRATIONEN : []).filter((i) => i && typeof i.id === 'string' && i.cfg && farben.some((f) => f.id === i.cfg.farbe))
    .map((i) => { try { return { ...i, cfg: gueltig(i.cfg) }; } catch { return null; } }).filter(Boolean);
  for (const i of ideen) i.kode = G.kodiere(i.cfg);
  if (!el || !ideen.length) {
    // Noch keine Ideen: den Abschnitt und die Wege dorthin sauber ausblenden
    if (abschnitt) abschnitt.hidden = true;
    for (const a of document.querySelectorAll('main a[href="#ls-ideen"]')) a.hidden = true;
    return;
  }
  // Fertige Bilder nennt der Server (#ls-daten.bilder, Licht aus; .bilderAn, Licht an); für alle anderen bleibt die gezeichnete Karte — ohne Fehlabrufe
  const bilder = new Set(Array.isArray(daten.bilder) ? daten.bilder : []);
  const bilderAn = new Set(Array.isArray(daten.bilderAn) ? daten.bilderAn : []);
  el.innerHTML = ideen.map((i, n) => {
    const f = farbeVon(i.cfg.farbe), id = encodeURIComponent(i.id);
    const zeichnung = B.ersatzBild({ punkte: G.profil(i.cfg, 48), cfg: i.cfg, familie: oberflaecheVon(i.cfg.oberflaeche)?.familie, hex: f.hex, finish: f.finish, licht: true, kennung: `i${n}`, lampeBis: lampenEnde(), klasse: 'ls-idee-zeichnung' });
    const bild = bilder.has(i.id) ? `<img src="/lampen/img/${id}-600.webp" srcset="/lampen/img/${id}-600.webp 600w, /lampen/img/${id}-1200.webp 1200w" sizes="(max-width:700px) 50vw, (max-width:1100px) 33vw, 25vw" alt="" width="600" height="600" loading="lazy" decoding="async">` : '';
    // Farbe des Bildes gerade nur auf Anfrage: das steht dabei, dazu der Preis der Form in einer bestellbaren Farbe
    const p = stueckpreis(i.cfg), andere = p === null && handel && f.aufAnfrage ? preisAndereFarbe(i.cfg) : null;
    const kosten = p !== null ? euro(p) : handel && f.aufAnfrage ? `Farbe auf Anfrage${andere !== null ? `, andere ab ${euro(andere)}` : ''}` : '';
    return `<button type="button" class="ls-idee" data-idee="${esc(i.id)}"${bild && bilderAn.has(i.id) ? ' data-an="1"' : ''} aria-pressed="false"><span class="ls-idee-bild">${zeichnung}${bild}</span><span class="ls-idee-name">${esc(i.name || '')}</span><span class="ls-idee-satz">${esc(strich(i.satz))}</span>${kosten ? `<span class="ls-idee-preis">${esc(kosten)}</span>` : ''}</button>`;
  }).join('');
  // Lädt ein Bild doch nicht, bleibt die Zeichnung darunter stehen
  for (const img of el.querySelectorAll('img')) img.addEventListener('error', () => img.remove(), { once: true });
  // „Das Licht geht an“: Das zweite Bild (gleicher Blick, Licht an) kommt erst, wenn jemand die Karte mit der Maus überfährt oder mit
  // der Tastatur ansteuert — beim Laden der Seite entsteht dafür kein Abruf. Eingeblendet wird es per CSS (lampen.css), sobald es
  // fertig dekodiert ist (.ist-da); am Finger-Bildschirm bleibt es beim einen Bild.
  const mitMaus = () => { try { return matchMedia('(hover: hover)').matches; } catch { return false; } };
  const lichtAn = (knopf) => {
    if (!knopf || knopf.dataset.an !== '1') return;
    const rahmen = knopf.querySelector('.ls-idee-bild'), aus = rahmen && rahmen.querySelector('img:not(.ls-idee-an)');
    if (!aus) { delete knopf.dataset.an; return; }                             // das erste Bild ist ausgefallen: Die Zeichnung bleibt
    knopf.dataset.an = '2';
    const id = encodeURIComponent(knopf.dataset.idee), img = new Image(600, 600);
    img.className = 'ls-idee-an'; img.alt = ''; img.decoding = 'async'; img.sizes = aus.sizes;
    img.srcset = `/lampen/img/${id}-an-600.webp 600w, /lampen/img/${id}-an-1200.webp 1200w`;
    img.src = `/lampen/img/${id}-an-600.webp`;
    img.addEventListener('error', () => img.remove(), { once: true });
    const zeigen = () => requestAnimationFrame(() => img.classList.add('ist-da'));
    img.addEventListener('load', () => { (img.decode ? img.decode() : Promise.resolve()).then(zeigen, zeigen); }, { once: true });
    rahmen.append(img);
  };
  el.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse' && mitMaus()) lichtAn(e.target.closest?.('button[data-idee]')); });
  el.addEventListener('focusin', (e) => { const k = e.target.closest?.('button[data-idee]'); try { if (k && k.matches(':focus-visible')) lichtAn(k); } catch { /* alter Browser: ohne */ } });
  el.addEventListener('click', (e) => {
    const k = e.target.closest('button[data-idee]'), idee = k && ideen.find((i) => i.id === k.dataset.idee);
    if (idee) ladeIdee(idee);
  });
}
/**
 * Zu einem Abschnitt rollen und genau dort ankommen. Weiches Rollen rechnet sein Ziel beim Start aus; ändert sich unterwegs die Seite
 * (Regler-Zeilen kommen und gehen, der Druck-Check trifft unter Last erst während des Rollens ein), hält der Browser den sichtbaren
 * Inhalt fest („scroll anchoring“) und das Rollen endet daneben — einmal waren es 69 px, etwa eine Regler-Zeile. Darum: Festhalten
 * solange aus, und wenn die Seite ruht, einmal ohne Bewegung nachsetzen. Rollt der Mensch inzwischen selbst, bleibt alles, wie er will.
 */
let rollNr = 0;
function rolleZu(ziel) {
  if (!ziel) return;
  const nr = ++rollNr, wurzel = document.documentElement, griffe = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
  let fertig = false;
  const ende = (nachsetzen) => {
    if (fertig) return;
    fertig = true;
    for (const g of griffe) removeEventListener(g, selbst, true);
    if (nr !== rollNr) return;                                               // ein neueres Rollen hat übernommen
    wurzel.style.overflowAnchor = '';
    if (nachsetzen) ziel.scrollIntoView({ behavior: 'instant', block: 'start' });
  };
  const selbst = () => ende(false);
  wurzel.style.overflowAnchor = 'none';
  for (const g of griffe) addEventListener(g, selbst, { capture: true, passive: true });
  ziel.scrollIntoView({ behavior: ruhig() ? 'instant' : 'smooth', block: 'start' });
  // Ruht die Seite seit 220 ms (oder nach spätestens 4 s), ist das Rollen vorbei. Gemessen wird erst ab dem ersten Bild danach —
  // hält der Neubau die Seite kurz an, zählt diese Pause nicht als Ruhe.
  const start = performance.now();
  let y = null, seit = 0;
  const schau = () => {
    if (fertig || nr !== rollNr) { ende(false); return; }
    const jetzt = performance.now();
    if (scrollY !== y) { y = scrollY; seit = jetzt; }
    if (jetzt - seit >= 220 || jetzt - start > 4000) { ende(true); return; }
    requestAnimationFrame(schau);
  };
  requestAnimationFrame(schau);
}
function ladeIdee(idee) {
  groesseBeruehrt = true;                                                    // die Größe der Idee gilt als gewählt
  gemerkt.clear(); drallBewegt = false;
  setze({ ...idee.cfg }, { grund: 'idee' });
  ladeBuehne();
  const ziel = $('ls-konfigurator'), titel = $('ls-konf-titel');
  rolleZu(ziel);
  // Fokus an den Anfang des Konfigurators (Tastatur und Screenreader landen dort, wo es weitergeht) — ohne zweites Springen
  if (titel) { titel.tabIndex = -1; titel.focus({ preventScroll: true }); }
  melde(`„${idee.name}“ geladen – jetzt kannst du ihn verändern.`);
}
function zeigeIdeenWahl() {
  if (!ideen.length) return;
  const kode = G.kodiere(cfg);
  for (const k of $('ls-inspiration')?.querySelectorAll('button[data-idee]') || []) {
    k.setAttribute('aria-pressed', String(ideen.find((i) => i.id === k.dataset.idee)?.kode === kode));
  }
}

/* ---------- Start ---------- */
async function ladeGeometrie() {
  // Das Modul ist groß; ein Ladefehler (Funkloch) wird einmal wiederholt
  try { return await import('./lampen-geometrie.js'); } catch {
    await new Promise((r) => setTimeout(r, 1500));
    return import(`./lampen-geometrie.js?neu=${Date.now()}`);
  }
}
async function start() {
  if (!$('ls-konfigurator')) return;
  try { G = await ladeGeometrie(); } catch (e) {
    console.info('[lampen] Geometrie nicht geladen:', e?.message || e);
    status('Der Konfigurator ließ sich nicht laden. Lade die Seite bitte neu.');
    return;
  }
  const daten = liesDaten();
  liesKauf(daten);
  // Nur Farben, die die Kurzform tragen kann (sonst ginge die Wahl beim Teilen verloren)
  farben = (Array.isArray(daten.farben) ? daten.farben : []).filter((f) => f && typeof f.id === 'string' && /^#[0-9a-f]{6}$/i.test(f.hex || '')
    && G.normalisiere({ ...G.standard(), farbe: f.id }).farbe === f.id);
  cfg = ausAdresse();
  const farbeAusLink = linkFarbeErsetzen();   // Lampen – Farben
  groesseBeruehrt = !!cfg;
  if (!cfg) cfg = gueltig(G.standard());

  baueFormen(); baueOberflaechen(); baueFarben(); baueIdeen(daten);
  verdrahteRegler(); verdrahteKauf();
  $('ls-licht')?.addEventListener('click', () => { setzeLicht(!licht); ladeBuehne(); });
  $('ls-modus')?.addEventListener('click', (e) => { const k = e.target.closest('button[data-modus]'); if (k) setzeModus(k.dataset.modus); });
  $('ls-teilen')?.addEventListener('click', teile);
  // Zum Formular („Schreib uns zu diesem Schirm“, „Farbe anfragen“, „Schirm anfragen“): Der Link springt von selbst — hier wird nur die
  // Nachricht vorbereitet
  for (const id of ['ls-frage', 'ls-anfragen']) {
    $(id)?.addEventListener('click', () => { try { schirmEintragen({ zusammenfassung: zusammenfassung(), link: link() }); } catch { /* das Formular geht auch ohne */ } });
  }
  const stl = $('ls-stl');
  if (stl) { if (kannBauen() && typeof G.stlBinaer === 'function') stl.addEventListener('click', ladeStl); else stl.hidden = true; }

  setzeLicht(lichtStart, { start: true });
  druecke($('ls-modus'), 'modus', modus);
  zeigeAlles();
  // Lampen – Farben: Farbe aus dem Link gibt es hier nicht (gueltig bzw. linkFarbeErsetzen hat sie ersetzt) — sagen, statt still zu tauschen
  if (farbeAusLink) melde(`Die Farbe aus dem Link haben wir gerade nicht – wir zeigen den Schirm in ${farbeVon(cfg.farbe).name}.`, { bleibt: true });
  // Eine ungültige oder veraltete Kurzform in der Adresse wird still durch die gültige ersetzt
  if (new URLSearchParams(location.search).has('s')) schreibeAdresse();
  // Aus dem Warenkorb („Farbe anfragen“) direkt zum Formular: Der Browser ist gesprungen, bevor die Kacheln da waren — nachsetzen, Schirm eintragen
  if (location.hash === '#ls-anfrage' && groesseBeruehrt) {
    try { schirmEintragen({ zusammenfassung: zusammenfassung(), link: link() }); } catch { /* das Formular geht auch ohne */ }
    rolleZu($('ls-anfrage'));
  }
  planeNetz(false);
  wacheBuehne();
}
start();
