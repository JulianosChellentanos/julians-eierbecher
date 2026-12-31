// formsam — Lampenschirm als Produkt ('lampe'): Preis, Gewicht, Druckzeit und Beschriftung aus der Konfiguration. Reine Rechnung ohne
// DOM und ohne Importe — dieselbe Datei nutzen pricing.js (Warenkorb, Kasse, /lampen), server.js und lib/ (Preis der Kasse, Rechnung,
// Mails, Finanzen) und der Admin. Die Geometrie (lampen/js/lampen-geometrie.js, ≈ 180 KB) zieht die Startseite dafür nicht mit.
//
// config einer Position = normalisierte Schirm-Konfiguration aus lampen-geometrie.js normalisiere():
//   { form, d, h, stufen?, oberflaeche, anzahl?, tiefe?, drall?, dichte?, farbe }   (mm, Grad)
// Der Server nimmt nur Positionen an, die schon genau so aussehen (lib/eingaben.js) — hier wird deshalb nur noch gerechnet.
//
// Preis = Grundpreis + Gewicht · Preis je 100 g + Aufschlag der Oberfläche, auf 5 € gerundet minus 10 Cent (…4,90 / …9,90), mindestens
// der Mindestpreis. Das Gewicht kommt aus einer Näherung statt aus dem 3D-Netz: Browser und Server müssen ohne Geometrie und auf den
// Cent gleich rechnen, und der Preis steht sofort beim Schieben der Regler.
// Tabellen (Formen, Oberflächen, Regler-Namen) = Spiegel von FORMEN/OBERFLAECHEN — tools/test-lampen-produkt.mjs vergleicht sie.

/** f = Gewichtsfaktor der Form (Gramm je 100 cm² Durchmesser × Höhe bei glatter Wand) — aus 845 gebauten Schirmen angepasst */
export const LAMPEN_FORMEN = {
  kegel: { name: 'Kegel', f: 26.3, dMin: 160, hMin: 100 }, kuppel: { name: 'Kuppel', f: 28.6, dMin: 150, hMin: 100 },
  glocke: { name: 'Glocke', f: 25.5, dMin: 180, hMin: 110 }, kugel: { name: 'Kugel', f: 32.9, dMin: 150, hMin: 110 },
  tropfen: { name: 'Tropfen', f: 29.4, dMin: 150, hMin: 150 }, trommel: { name: 'Trommel', f: 35.1, dMin: 130, hMin: 80 },
  stapel: { name: 'Stapel', f: 36.5, dMin: 130, hMin: 110 }, stufen: { name: 'Stufen', f: 29.5, dMin: 160, hMin: 110 },
  laterne: { name: 'Laterne', f: 29.5, dMin: 170, hMin: 130 }, taille: { name: 'Taille', f: 29.7, dMin: 160, hMin: 150 },
  tulpe: { name: 'Tulpe', f: 32.0, dMin: 140, hMin: 140 }, pilz: { name: 'Pilz', f: 31.9, dMin: 180, hMin: 80 },
  zwiebel: { name: 'Zwiebel', f: 29.8, dMin: 160, hMin: 190 },
};
/** o = Gewichtsfaktor gegenüber der glatten Wand; familie bestimmt den Aufschlag; regler = Beschriftung je Regler */
export const LAMPEN_OBERFLAECHEN = {
  glatt: { name: 'Glatt', familie: 'gefaltet', o: 1.0, regler: {} },
  rippen: { name: 'Rippen', familie: 'gefaltet', o: 1.05, regler: { anzahl: 'Rippen', tiefe: 'Tiefe', drall: 'Drall' } },
  plissee: { name: 'Plissee', familie: 'gefaltet', o: 1.2, regler: { anzahl: 'Falten', tiefe: 'Tiefe', drall: 'Drall' } },
  lamellen: { name: 'Lamellen', familie: 'gefaltet', o: 1.14, regler: { anzahl: 'Lamellen', tiefe: 'Tiefe', drall: 'Drall' } },
  duene: { name: 'Düne', familie: 'gefaltet', o: 1.04, regler: { anzahl: 'Wellen', tiefe: 'Tiefe', drall: 'Drall', dichte: 'Schwünge' } },
  ringe: { name: 'Ringe', familie: 'gefaltet', o: 1.09, regler: { anzahl: 'Ringe', tiefe: 'Tiefe' } },
  facetten: { name: 'Facetten', familie: 'gefaltet', o: 1.01, regler: { anzahl: 'Ecken', dichte: 'Lagen' } },
  waben: { name: 'Waben', familie: 'relief', o: 1.31, regler: { anzahl: 'Waben rundum', tiefe: 'Relief' } },
  zellen: { name: 'Zellen', familie: 'relief', o: 1.34, regler: { tiefe: 'Relief', dichte: 'Dichte' } },
  flechtwerk: { name: 'Flechtwerk', familie: 'relief', o: 1.69, regler: { anzahl: 'Bänder', tiefe: 'Relief', drall: 'Neigung' } },
  netz: { name: 'Netz', familie: 'durchbrochen', o: 0.91, regler: { anzahl: 'Stege', dichte: 'Dichte' } },
  sterne: { name: 'Sterne', familie: 'durchbrochen', o: 1.56, regler: { anzahl: 'Sterne', dichte: 'Größe' } },
  schlitze: { name: 'Schlitze', familie: 'durchbrochen', o: 1.26, regler: { anzahl: 'Schlitze', drall: 'Neigung', dichte: 'Reihen' } },
};
/** Höchste Leistung des LED-Leuchtmittels in Watt — vorsichtige Grenze für PLA (weich ab ≈ 55 °C), kein Messwert */
export const LAMPEN_LED_WATT = 7;
/** Pflichthinweis am Produkt (Seite, Warenkorb, Kasse, Rechnung, Mails) */
export const LAMPEN_HINWEIS = `Nur der Schirm, ohne Fassung und Leuchtmittel. Für E27-Fassungen mit Außengewinde und Schraubring. Nur LED-Leuchtmittel bis ${LAMPEN_LED_WATT} Watt.`;
/** Kurzform für enge Stellen (Warenkorb-Zeile, Rechnungsposition) */
export const LAMPEN_HINWEIS_KURZ = `nur Schirm, für E27, nur LED bis ${LAMPEN_LED_WATT} W`;

const eigen = (o, k) => (typeof k === 'string' && Object.hasOwn(o, k) ? o[k] : null);
/** Ist das eine Schirm-Konfiguration, aus der sich Preis und Text ableiten lassen? (die volle Prüfung macht der Server) */
export const istLampe = (c) => !!c && typeof c === 'object' && !!eigen(LAMPEN_FORMEN, c.form) && !!eigen(LAMPEN_OBERFLAECHEN, c.oberflaeche)
  && Number(c.d) >= 100 && Number(c.d) <= 300 && Number(c.h) >= 50 && Number(c.h) <= 300;

/** Geschätztes Gewicht des Schirms in Gramm (Median der Abweichung vom 3D-Modell ≈ 5 %) — 0 bei einer unbrauchbaren Konfiguration */
export function lampenGewicht(c) {
  if (!istLampe(c)) return 0;
  const d = Number(c.d), h = Number(c.h);
  return LAMPEN_FORMEN[c.form].f * LAMPEN_OBERFLAECHEN[c.oberflaeche].o * d * (h + 0.15 * d) / 1e4;
}
/** Druckzeit je Gramm in Minuten (0,2-mm-Schichten, 0,9-mm-Wand) — Annahme für Warteschlange und Finanzen */
const MINUTEN_JE_GRAMM = 2;
export const lampenDruckMinuten = (c) => lampenGewicht(c) * MINUTEN_JE_GRAMM;

// ---------------------------------------------------------------------------
// Preiswerte (settings.pricing.lampe, Admin → Preise & Gutscheine)
// ---------------------------------------------------------------------------
export const LAMPEN_PREIS_VORGABE = Object.freeze({ grund: 35, je100g: 15, relief: 5, durchbrochen: 8, mindest: 44.9 });
/** Feld → Beschriftung und Grenzen (Admin-Formular und Prüfung im Server) */
export const LAMPEN_PREIS_FELDER = {
  grund: { name: 'Grundpreis', min: 0, max: 500 },
  je100g: { name: 'Preis je 100 g', min: 0, max: 200 },
  relief: { name: 'Aufschlag Relief', min: 0, max: 200 },
  durchbrochen: { name: 'Aufschlag durchbrochen', min: 0, max: 200 },
  mindest: { name: 'Mindestpreis', min: 1, max: 500 },
};
const r2 = (v) => Math.round(v * 100) / 100;
const zahl = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' && v.length < 20 ? Number(v.trim().replace(',', '.')) : NaN);
/** Eingabe prüfen → { werte } (ganze Cent) oder { fehler, feld }; fehlende Felder nehmen ihren Wert aus alt */
export function lampenPreisPruefen(roh, alt = LAMPEN_PREIS_VORGABE) {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return { fehler: 'Lampenschirme: ungültiges Format', feld: null };
  const werte = {};
  for (const [k, f] of Object.entries(LAMPEN_PREIS_FELDER)) {
    const n = zahl(roh[k] === undefined ? alt[k] : roh[k]);
    if (!Number.isFinite(n) || n < f.min || n > f.max) return { fehler: `Lampenschirme – ${f.name}: bitte einen Betrag von ${f.min} bis ${f.max} € angeben`, feld: k };
    werte[k] = r2(n);
  }
  return { werte };
}
/** Gespeicherte Werte laden: Fehlendes oder Unbrauchbares fällt je Feld auf die Vorgabe zurück */
export function lampenPreisLaden(roh) {
  const o = roh && typeof roh === 'object' && !Array.isArray(roh) ? roh : {}, aus = {};
  for (const [k, f] of Object.entries(LAMPEN_PREIS_FELDER)) {
    const n = zahl(o[k]);
    aus[k] = Number.isFinite(n) && n >= f.min && n <= f.max ? r2(n) : LAMPEN_PREIS_VORGABE[k];
  }
  return aus;
}
/** Preis eines Schirms in € (ohne Farbaufpreis und Aktion) — null bei unbrauchbarer Konfiguration oder fehlenden Preiswerten */
export function lampenPreis(c, werte) {
  if (!istLampe(c) || !werte || !Number.isFinite(Number(werte.grund)) || !Number.isFinite(Number(werte.je100g))) return null;
  const auf = Number(werte[LAMPEN_OBERFLAECHEN[c.oberflaeche].familie]) || 0;   // 'gefaltet' hat keinen Aufschlag
  const roh = Number(werte.grund) + Number(werte.je100g) * lampenGewicht(c) / 100 + auf;
  return r2(Math.max(Number(werte.mindest) || 0, Math.round(roh / 5) * 5 - 0.1));
}
/** Kleinster Schirm je Form × Oberfläche — günstigste Varianten für „ab …“ (pricing.js abPreis) */
export const lampenKleinste = () => Object.entries(LAMPEN_FORMEN).flatMap(([form, f]) =>
  Object.keys(LAMPEN_OBERFLAECHEN).map((oberflaeche) => ({ form, d: f.dMin, h: f.hMin, oberflaeche })));

// ---------------------------------------------------------------------------
// Beschriftung (Warenkorb, Kasse, Rechnung, Druckzettel, Mails, Admin) — überall dieselben Worte
// ---------------------------------------------------------------------------
const de = (v) => String(r2(Number(v) || 0)).replace('.', ',').replace('-', '−');
/** „Lampenschirm Kuppel · Zellen“ */
export function lampenTitel(c) {
  const f = eigen(LAMPEN_FORMEN, c?.form), o = eigen(LAMPEN_OBERFLAECHEN, c?.oberflaeche);
  return ['Lampenschirm', f?.name].filter(Boolean).join(' ') + (o ? ` · ${o.name}` : '');
}
/** „Ø 220 × 160 mm“ */
export const lampenMasse = (c) => (Number(c?.d) > 0 && Number(c?.h) > 0 ? `Ø ${de(c.d)} × ${de(c.h)} mm` : '');
/** Einstellungen der Form und Oberfläche als Liste: ['4 Stufen', '48 Falten', 'Tiefe 4 mm', 'Drall 30°'] — „gerade“ steht nicht da */
export function lampenDetails(c) {
  const o = eigen(LAMPEN_OBERFLAECHEN, c?.oberflaeche), aus = [];
  if (Number(c?.stufen) > 0) aus.push(`${de(c.stufen)} Stufen`);
  if (!o) return aus;
  const da = (k) => o.regler[k] && Number.isFinite(Number(c[k]));
  if (da('anzahl')) aus.push(`${de(c.anzahl)} ${o.regler.anzahl}`);
  if (da('tiefe')) aus.push(`${o.regler.tiefe} ${de(c.tiefe)} mm`);
  if (da('drall') && Number(c.drall) !== 0) aus.push(`${o.regler.drall} ${de(c.drall)}°`);
  if (da('dichte')) aus.push(['Dichte', 'Größe'].includes(o.regler.dichte) ? `${o.regler.dichte} Stufe ${de(c.dichte)}` : `${de(c.dichte)} ${o.regler.dichte}`);
  return aus;
}
/** Ein Text für Listen: „Lampenschirm Kuppel · Zellen · Ø 220 × 160 mm · Relief 1,3 mm · Dichte Stufe 3“ */
export const lampenText = (c) => [lampenTitel(c), lampenMasse(c), ...lampenDetails(c)].filter(Boolean).join(' · ');

const KUERZEL = { anzahl: 'a', tiefe: 't', drall: 'd', dichte: 'q' };
const kurz = (x) => String(r2(Number(x) || 0)).replace('.', 'k');
/** Kurzform wie lampen-geometrie.js kodiere() für eine schon normalisierte Konfiguration: „kuppel.220x160.zellen.t1k3.q3.elfenbein“ */
export function lampenKode(c) {
  if (!istLampe(c)) return '';
  const teile = [c.form, `${c.d}x${c.h}`];
  if (c.stufen !== undefined) teile.push(`s${c.stufen}`);
  teile.push(c.oberflaeche);
  for (const k of Object.keys(KUERZEL)) if (c[k] !== undefined) teile.push(KUERZEL[k] + kurz(c[k]));
  return [...teile, c.farbe].join('.');
}
/** Adresse, die genau diesen Schirm im Konfigurator öffnet (ziel 'anfrage': im Formular, z. B. für eine Farbe auf Anfrage) */
export const lampenLink = (c, ziel = 'konfigurator') => `/lampen${istLampe(c) ? `?s=${encodeURIComponent(lampenKode(c))}` : ''}#ls-${ziel}`;
