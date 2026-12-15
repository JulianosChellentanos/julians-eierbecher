/**
 * formsam – Seite /lampen: „Lampenschirme aus dem 3D-Drucker“ (Vorschau, noch nicht bestellbar; noindex, nicht in der Sitemap).
 *
 * Liefert das HTML über rahmen() aus lib/seiten.js (Kopf, Fuß, Grundstile); die Gestaltung steht in public/lampen/lampen.css, die
 * Bedienung in public/lampen/js/seite.js (Konfigurator) und public/lampen/js/anfrage.js (Formular). Diese Datei enthält nur Text und
 * Gerüst — alles, was der Konfigurator zeigt (Formen, Oberflächen, Farbfelder, Ideen), füllt das Skript in die leeren Behälter.
 *
 * DOM-Vertrag (tmp-tests/lampen/spezifikation.md, Abschnitt 4.3) — Kennungen mit Vorsatz „ls-“:
 *   #ls-konfigurator   Wurzel des Konfigurators (data-stl="1", wenn der Shop Druckdateien herausgibt)
 *   #ls-buehne         Behälter der 3D-Bühne (leer; daneben, nicht darin: #ls-buehne-status, #ls-licht, #ls-modus)
 *   #ls-licht          Schalter „Licht“ (button, aria-pressed)
 *   #ls-modus          Gruppe mit zwei button[data-modus="haengend"|"stehend"] (aria-pressed)
 *   #ls-formen, #ls-oberflaechen, #ls-farben      leere Gruppen für Kacheln und Farbfelder
 *   #ls-d, #ls-h, #ls-stufen, #ls-anzahl, #ls-tiefe, #ls-drall, #ls-dichte   Regler (input[type=range]) mit Ausgabe #…-wert und
 *                      Zeile #…-zeile (hidden = Regler gibt es bei dieser Form/Oberfläche nicht)
 *   #ls-zusammen, #ls-masse, #ls-check            Zusammenfassung, Maße/Gewicht, Druck-Check
 *   #ls-anfragen (Link zum Formular), #ls-teilen, #ls-stl (nur mit data-stl="1")
 *   #ls-inspiration    leeres Raster der kuratierten Schirme
 *   #ls-formular       Formular (Felder name, email, nachricht, Falle website)
 *   #ls-daten          <script type="application/json"> { farben: [{ id, name, hex, finish }], stl, bilder: [Kennung], bilderAn: [Kennung] }
 *                      (bilder = Ideen, zu denen public/lampen/img/<Kennung>-600.webp und -1200.webp bereitliegen; bilderAn = die davon,
 *                      zu denen es auch das Bild „Licht an“ gibt, <Kennung>-an-600.webp und -an-1200.webp — das Skript ruft nur diese ab)
 * Zusätze über den Vertrag hinaus (alle optional für das Skript): #ls-buehne-status (Text über der Bühne, z. B. „3D-Ansicht lädt …“),
 * #ls-form-hinweis und #ls-oberflaeche-hinweis (Satz zur gewählten Form bzw. Oberfläche, sichtbar statt nur im title der Kachel),
 * #ls-farbe-hinweis (Satz zur gewählten Farbe), #ls-meldung (Rückmeldung zu „Link teilen“/„STL laden“), #ls-feinschliff (Gruppe der
 * Oberflächen-Regler; blendet sich per CSS aus, wenn alle ihre Zeilen hidden sind).
 *
 * Ohne JavaScript: Die Bedienung (.ls-nur-js) ist ausgeblendet, an ihrer Stelle stehen kurze Hinweise mit der Kontaktadresse — die
 * erklärenden Abschnitte (Fassung, Gut zu wissen) sind reines HTML.
 *
 * Ehrlichkeit: kein Preis (Ausnahme: die unverbindliche Preisschätzung, nur wenn settings.lampen.preis.zeigen — siehe „Preisschätzung“
 * unten), keine Lieferzeit, keine Sicherheits-, Norm- oder Prüfzeichen-Aussagen, keine Bewertungen, keine Wattzahl, kein Markenname.
 * Erlaubt ist nur, was tmp-tests/lampen/recherche.md unter „Für die Texte“ nennt: E27-Fassungen mit Außengewinde und
 * Schraubring, nur LED, nur der Schirm, „nicht flammhemmend“, Material noch offen, „ohne Stützen druckbar“ als Aussage über die
 * Geometrie (nie über Probedrucke). Die Maße sind abgeleitet — nichts als „genormt“ ausgeben.
 *
 * Zahlen im Text (Stellen mit dem Kommentar „KENNWERT“): Lochmaß, Ring, Bauraum, Überhang, Wandstärke und Leuchtmittel kommen zur
 * Laufzeit aus KENNWERTE in public/lampen/js/lampen-geometrie.js (kennwerte()) — keine Zahl steht hier ein zweites Mal. Lässt sich die
 * Geometrie einmal nicht laden, erscheint die Seite trotzdem: dann mit denselben Sätzen ohne Zahl.
 */
import { existsSync, readdirSync } from 'node:fs';
import { rahmen } from './seiten.js';
// Lampen – Preisschätzung: Rechnung und Prüfung (dieselbe Datei rechnet im Konfigurator und in der Admin-Vorschau)
import { preisWerteLaden, preisWertePruefen, schaetzungPruefen } from '../public/lampen/js/lampen-preis.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * KENNWERTE der Geometrie — dieselbe Datei, die der Konfigurator im Browser lädt (ohne DOM, ohne Importe, läuft auch in Node). Einmal
 * beim Start gelesen; ein Fehler dort (die Datei gehört dem Konfigurator) darf den Shop nicht aufhalten: dann bleibt GEOMETRIE leer und
 * die Seite nennt keine Maße.
 */
let GEOMETRIE = null;
/** Gibt es Oberflächen mit Durchbrüchen (familie „durchbrochen“)? Dann fällt Licht nicht nur aus der Öffnung — der Satz zu dunklen Farben sagt es. */
let DURCHBROCHEN = false;
/** Tiefstes Relief (mm über der Wand), das eine Oberfläche der Familie „relief“ anbietet (regler.tiefe.max) — 0 = unbekannt */
let RELIEF_TIEFE = 0;
/** Größter Wert von regler.tiefe.max über die Relief-Oberflächen einer Liste (0, wenn es keine gibt) */
export function reliefTiefe(oberflaechen) {
  if (!Array.isArray(oberflaechen)) return 0;
  const werte = oberflaechen.filter((o) => o?.familie === 'relief').map((o) => o?.regler?.tiefe?.max).filter((x) => typeof x === 'number' && Number.isFinite(x) && x > 0);
  return werte.length ? Math.max(...werte) : 0;
}
/**
 * Trägt die Kurzform des Konfigurators diese Farbkennung? Dieselbe Probe wie in seite.js (start): Was dort herausfiele, gibt der Server
 * gar nicht erst aus. Der Shop erlaubt mehr Kennungen (auch „_“, Großbuchstaben, 40 Zeichen) als die Kurzform; ohne Geometrie-Modul
 * gilt jede als tragbar.
 */
let traegtFarbe = () => true;
let GEO_MODUL = null;   // das ganze Geometrie-Modul (null, wenn es sich nicht laden ließ)
try {
  const modul = await import('../public/lampen/js/lampen-geometrie.js');
  GEO_MODUL = modul;   // Lampen – Preisschätzung: Gewichte der Ideen (ideenGewichte)
  GEOMETRIE = modul.KENNWERTE || null;
  DURCHBROCHEN = Array.isArray(modul.OBERFLAECHEN) && modul.OBERFLAECHEN.some((o) => o?.familie === 'durchbrochen');
  RELIEF_TIEFE = reliefTiefe(modul.OBERFLAECHEN);
  if (typeof modul.normalisiere === 'function' && typeof modul.standard === 'function') {
    traegtFarbe = (id) => { try { return modul.normalisiere({ ...modul.standard(), farbe: id }).farbe === id; } catch { return true; } };
  }
}
catch (err) { console.warn('Lampenschirme: Kennwerte nicht ladbar – /lampen erscheint ohne Maße:', err?.message || err); }

// ---------------------------------------------------------------------------
// Lampen – Preisschätzung (settings.lampen.preis; Rechnung in public/lampen/js/lampen-preis.js)
//   lampenEinstellungenLaden(roh)          → { preis } — Serverstart: fehlende oder kaputte Felder bekommen ihre Vorgabe, zeigen nur mit true
//   lampenEinstellungenAus(patch, alt)     → { preis } — Admin-Speichern: streng geprüft, wirft Error mit httpCode 400 (Meldung beginnt mit
//                                            „Lampenschirme – Preisschätzung:“)
//   ideenGewichte()                        → Promise [{ id, name, familie, gewichtG }] — die Ideen aus INSPIRATIONEN, einmal je Prozess in
//                                            Vorschau-Qualität gebaut (wie der Konfigurator), zwischen zwei Ideen gibt der Server die
//                                            Hand frei (setImmediate); ohne Geometrie-Modul []
//   lampenPreisSeite(einstellung, hinweise) → Promise null (Schätzung aus) | { werte, ideen: { Kennung: Gramm }, ust, versandHtml } für
//                                            lampenSeite({ preis })
//   lampenAnfrageSchaetzung(einstellung, roh) → { von, bis, text } | null — eine aus dem Konfigurator mitgeschickte Schätzung, nur wenn die
//                                            Schätzung an ist und die Zahlen plausibel sind (schaetzungPruefen)
// ---------------------------------------------------------------------------
export function lampenEinstellungenLaden(roh) {
  const r = roh && typeof roh === 'object' && !Array.isArray(roh) ? roh : {};
  return { preis: preisWerteLaden(r.preis) };
}
export function lampenEinstellungenAus(patch, alt) {
  const fehler = (text) => Object.assign(new Error(`Lampenschirme – Preisschätzung: ${text}`), { httpCode: 400 });
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw fehler('ungültiges Format');
  const neu = lampenEinstellungenLaden(alt);
  if (patch.preis !== undefined) {
    const p = preisWertePruefen(patch.preis);
    if (p.fehler) throw fehler(p.fehler);
    neu.preis = p.werte;
  }
  return neu;
}
let gewichteVersprechen = null;
export function ideenGewichte() {
  if (!gewichteVersprechen) {
    gewichteVersprechen = (async () => {
      const G = GEO_MODUL, liste = [];
      if (!G || !Array.isArray(G.INSPIRATIONEN) || typeof G.baueSchirm !== 'function' || typeof G.normalisiere !== 'function') return liste;
      for (const i of G.INSPIRATIONEN) {
        if (!i || typeof i.id !== 'string' || !i.cfg) continue;
        await new Promise((weiter) => setImmediate(weiter));
        try {
          const cfg = G.normalisiere(i.cfg);
          const g = G.baueSchirm(cfg, { qualitaet: 'vorschau' })?.info?.gewichtG;
          const familie = (G.OBERFLAECHEN || []).find((o) => o?.id === cfg.oberflaeche)?.familie || '';
          if (typeof g === 'number' && Number.isFinite(g) && g > 0) liste.push({ id: i.id, name: String(i.name || i.id), familie, gewichtG: Math.round(g) });
        } catch (err) { console.warn(`Lampenschirme: Idee „${i.id}“ ließ sich für die Preisschätzung nicht bauen:`, err?.message || err); }
      }
      return liste;
    })();
  }
  return gewichteVersprechen;
}
export async function lampenPreisSeite(einstellung, { ust = '', versandHtml = '' } = {}) {
  const werte = lampenEinstellungenLaden(einstellung).preis;
  if (!werte.zeigen) return null;
  const ideen = {};
  for (const i of await ideenGewichte()) ideen[i.id] = i.gewichtG;
  const { zeigen, ...rechnung } = werte;
  return { werte: rechnung, ideen, ust: String(ust || ''), versandHtml: String(versandHtml || '') };
}
export function lampenAnfrageSchaetzung(einstellung, roh) {
  const werte = lampenEinstellungenLaden(einstellung).preis;
  return werte.zeigen ? schaetzungPruefen(werte, roh) : null;
}

/** Außengewinde einer E27-Fassung, ca. (mm) — Maß der Fassung, nicht des Schirms, deshalb kein Kennwert der Geometrie (recherche.md, 1.) */
const GEWINDE_E27 = 40;
const zahl = (n) => String(Math.round(n * 100) / 100).replace('.', ',');
/**
 * Die Zahlen für die Texte, fertig geschrieben (deutsches Komma) — oder null, wenn auch nur eine fehlt (dann stehen überall die Sätze
 * ohne Zahl; halbe Angaben gibt es nicht). wandVon/wandBis = dünnste und dickste Wand über alle Oberflächen: Die dickste ist die Wand
 * mit dem tiefsten Relief, das eine Oberfläche wirklich anbietet (WAND + relief, höchstens RELIEF_MAX) — RELIEF_MAX allein ist nur die
 * Grenze der Geometrie und wird von keiner Oberfläche erreicht; ohne Angabe zum Relief gilt RELIEF_MAX. lampenEnde = so weit
 * reicht ein übliches Leuchtmittel ab dem Ring in den Schirm (Fassung + Leuchtmittel).
 */
export function kennwerte(k = GEOMETRIE, relief = RELIEF_TIEFE) {
  if (!k || typeof k !== 'object') return null;
  const w = { loch: k.LOCH_D, ringD: k.RING_AUSSEN_D, ringDicke: k.RING_DICKE, bauD: k.BAURAUM?.d, bauH: k.BAURAUM?.h, ueberhang: k.UEBERHANG_MAX,
    wandVon: Math.min(k.WAND, k.RELIEF_MIN, k.WAND_GITTER), wandBis: Math.max(k.WAND, relief > 0 ? Math.min(k.RELIEF_MAX, k.WAND + relief) : k.RELIEF_MAX, k.WAND_GITTER),
    lampeD: k.LEUCHTMITTEL?.d, lampenEnde: k.FASSUNG_RAGT + k.LEUCHTMITTEL?.l, gewinde: GEWINDE_E27 };
  if (!Object.values(w).every((x) => typeof x === 'number' && Number.isFinite(x) && x > 0) || !(w.loch > w.gewinde) || !(w.ringD > w.loch) || !(w.wandBis > w.wandVon)) return null;
  return Object.fromEntries(Object.entries(w).map(([name, x]) => [name, zahl(x)]));
}

const TITEL = 'Lampenschirme aus dem 3D-Drucker – Vorschau · formsam';
const BESCHREIBUNG = 'Vorschau: Lampenschirme aus dem 3D-Drucker selbst gestalten – Form, Oberfläche und Farbe wählen und das Licht anknipsen. Noch nicht bestellbar.';

/**
 * Titelbild: public/lampen/img/hero-1600.webp und hero-800.webp schreibt tools/lampen-bilder.mjs (aus der 3D-Bühne, Wahl des Schirms
 * dort in TITELBILD). Solange hero-1600 fehlt, zeigt der Einstieg eine gezeichnete Leuchte (lampeGezeichnet) — so verweist die Seite
 * nie auf ein Bild, das es nicht gibt (kein 404, kein leerer Kasten). Sobald die Datei da ist, erscheint sie von selbst (Ausschnitt
 * 4:3, object-fit: cover); hero-800 kommt ins srcset, wenn es ebenfalls da ist. Das Bild ist eine 3D-Darstellung, kein Foto — das sagt
 * der Alternativtext und die kleine Zeile im Bild (.ls-bildhinweis). Der Text nennt bewusst nicht Form und Farbe: Die Wahl kann wechseln.
 */
const HERO = { pfad: '/lampen/img/hero-1600.webp', datei: new URL('../public/lampen/img/hero-1600.webp', import.meta.url),
  klein: '/lampen/img/hero-800.webp', dateiKlein: new URL('../public/lampen/img/hero-800.webp', import.meta.url),
  alt: '3D-Darstellung: ein kupferfarbener Lampenschirm mit schrägen Schlitzen auf einem Lampenfuß – das Licht fällt in Streifen auf Wand und Tisch', hinweis: '3D-Darstellung' };
const da = (datei) => { try { return existsSync(datei); } catch { return false; } };
const heroDa = () => da(HERO.datei);
/**
 * Kennungen der Ideen, zu denen vorgerenderte Bilder bereitliegen (tools/lampen-bilder.mjs): aus = <Kennung>-600.webp und -1200.webp
 * (Licht aus, das Bild der Karte), an = die davon, zu denen auch <Kennung>-an-600.webp und -an-1200.webp da sind (Licht an — die Karte
 * blendet beim Überfahren darauf über). Die Bedienung zeigt nur für diese ein <img>, für alle anderen ihre gezeichnete Karte — so
 * entsteht nie ein Abruf ins Leere (kein 404). „<Kennung>-an“ ist dabei nie eine eigene Kennung, solange es <Kennung> gibt.
 */
const BILD_ORDNER = new URL('../public/lampen/img/', import.meta.url);
function ideenBilder() {
  try {
    const namen = new Set(readdirSync(BILD_ORDNER));
    const paar = (id) => namen.has(`${id}-600.webp`) && namen.has(`${id}-1200.webp`);
    const alle = new Set([...namen].map((n) => /^([a-z0-9][a-z0-9-]{0,39})-600\.webp$/.exec(n)?.[1]).filter((id) => id && paar(id)));
    const aus = [...alle].filter((id) => !(id.endsWith('-an') && alle.has(id.slice(0, -3)))).sort();
    return { aus, an: aus.filter((id) => paar(`${id}-an`)) };
  } catch { return { aus: [], an: [] }; }
}

/** Wert als JSON für ein <script type="application/json">: „<“, „>“, „&“ und die Zeilentrenner U+2028/2029 maskiert — kein „</script>“ möglich */
const jsonImSkript = (wert) => JSON.stringify(wert).replace(/[<>&\u2028\u2029]/g, (z) => `\\u${z.charCodeAt(0).toString(16).padStart(4, '0')}`);

/** Farben des Shops (wie /api/colors) → nur, was die Seite braucht: Kennung, Name, Farbwert (#rrggbb), Finish — kein Aufpreis, keine Lieferzeit */
const farbProbe = new Map();      // Kennung → tragbar? (einmal je Kennung geprüft und, falls nicht, einmal gemeldet)
function farbeTragbar(id) {
  if (farbProbe.has(id)) return farbProbe.get(id);
  const ok = traegtFarbe(id) === true;
  if (farbProbe.size < 500) {
    farbProbe.set(id, ok);
    if (!ok) console.warn(`Lampenschirme: Farbe „${id}“ fehlt auf /lampen – ihre Kennung passt nicht in die Kurzform des Konfigurators (FARBE_MUSTER in public/lampen/js/lampen-geometrie.js)`);
  }
  return ok;
}
function farbListe(farben) {
  const aus = [];
  for (const f of Array.isArray(farben) ? farben : []) {
    const id = String(f?.id ?? ''), roh = String(f?.hex ?? '').toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{0,39}$/i.test(id) || !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/.test(roh) || !farbeTragbar(id)) continue;
    const hex = roh.length === 4 ? `#${[...roh.slice(1)].map((z) => z + z).join('')}` : roh;
    aus.push({ id, name: String(f.name || id).slice(0, 60), hex, finish: ['matt', 'metall', 'glanz'].includes(f.finish) ? f.finish : 'matt' });
  }
  return aus;
}

/**
 * Gezeichnete Pendelleuchte für den Einstieg (Platzhalter, bis es das gerenderte Titelbild gibt): Kuppel mit Falten, von innen
 * beleuchtet, leicht von unten gesehen. Das Profil ist ein Viertelkreis-Bogen — Radius r(φ) = r0 + (R − r0)·sin φ, Höhe
 * y(φ) = y0 + H·(1 − cos φ), φ = 0 … 90° —, waagrechte Kreise erscheinen als Ellipsen mit dem Seitenverhältnis e (nahe Kante oben).
 * Die Falten sind Meridiane im Abstand von 12°; so werden sie zum Rand hin von selbst dichter.
 */
function lampeGezeichnet() {
  const cx = 400, y0 = 196, r0 = 58, R = 226, H = 178, e = 0.115, yb = y0 + H;
  const z = (n) => (Math.round(n * 10) / 10).toString();
  const r = (phi) => r0 + (R - r0) * Math.sin(phi), y = (phi) => y0 + H * (1 - Math.cos(phi));
  const N = 24, phis = Array.from({ length: N + 1 }, (_, i) => (i / N) * Math.PI / 2);
  // Umriss: linke Flanke abwärts, hintere (untere) Randkante, rechte Flanke aufwärts, vordere (obere) Kante des Fassungsrings
  const links = phis.map((p) => `${z(cx - r(p))} ${z(y(p))}`), rechts = [...phis].reverse().map((p) => `${z(cx + r(p))} ${z(y(p))}`);
  const umriss = `M${links.join('L')}A${R} ${z(R * e)} 0 0 0 ${z(cx + R)} ${z(yb)}L${rechts.join('L')}A${r0} ${z(r0 * e)} 0 0 0 ${z(cx - r0)} ${z(y0)}Z`;
  // Falten auf der sichtbaren Außenseite: Meridian θ → x = cx + r·sin θ, y = y(φ) − e·r·cos θ
  const falten = [];
  for (let grad = -84; grad <= 84; grad += 12) {
    const s = Math.sin(grad * Math.PI / 180), c = Math.cos(grad * Math.PI / 180);
    falten.push(`M${phis.map((p) => `${z(cx + r(p) * s)} ${z(y(p) - e * r(p) * c)}`).join('L')}`);
  }
  const oben = y0 - r0 * e;
  return `<svg viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
<defs>
<radialGradient id="ls-z-raum" cx="50%" cy="58%" r="75%"><stop offset="0" stop-color="#46321f"/><stop offset=".55" stop-color="#241b15"/><stop offset="1" stop-color="#15110e"/></radialGradient>
<radialGradient id="ls-z-hof" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffc67c" stop-opacity=".5"/><stop offset=".5" stop-color="#ffb866" stop-opacity=".16"/><stop offset="1" stop-color="#ffb866" stop-opacity="0"/></radialGradient>
<linearGradient id="ls-z-kegel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd9a0" stop-opacity=".34"/><stop offset="1" stop-color="#ffd9a0" stop-opacity="0"/></linearGradient>
<linearGradient id="ls-z-schirm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a9662f"/><stop offset=".5" stop-color="#eaa557"/><stop offset="1" stop-color="#ffd58e"/></linearGradient>
<radialGradient id="ls-z-innen" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fffdf3"/><stop offset=".6" stop-color="#ffeab5"/><stop offset="1" stop-color="#f3bb62"/></radialGradient>
</defs>
<rect width="800" height="600" fill="url(#ls-z-raum)"/>
<circle cx="${cx}" cy="${z(yb - 30)}" r="360" fill="url(#ls-z-hof)"/>
<path d="M${cx - R} ${z(yb)}L${cx - R - 190} 600H${cx + R + 190}L${cx + R} ${z(yb)}Z" fill="url(#ls-z-kegel)"/>
<path d="M${cx} 0V${z(oben - 40)}" stroke="#8a7460" stroke-width="2.5" fill="none"/>
<rect x="${cx - 15}" y="${z(oben - 40)}" width="30" height="44" rx="3" fill="#3a2c21" stroke="#8a7460" stroke-width="1.5"/>
<path d="${umriss}" fill="url(#ls-z-schirm)"/>
<path d="${falten.join('')}" fill="none" stroke="#7d4416" stroke-opacity=".42" stroke-width="1.6" stroke-linecap="round"/>
<ellipse cx="${cx}" cy="${z(yb)}" rx="${R - 2}" ry="${z(R * e)}" fill="url(#ls-z-innen)"/>
</svg>`;
}

/**
 * Skizze „Eine Fassung für alle“: Fassung mit Außengewinde, Schirm im Schnitt (Ring mit glattem Loch), Schraubring, Leuchtmittel —
 * auseinandergezogen in der Reihenfolge des Zusammenbaus (hängend). Schrift 15 Einheiten: bei 320 px Bildbreite noch ≥ 11 px.
 * KENNWERT: Das Lochmaß steht als zweite Zeile unter „Ring des Schirms“ (nur mit Kennwerten). Die Skizze ist nicht maßstäblich —
 * deshalb keine Maßlinien; Ring außen und Dicke stehen neben der Skizze (.ls-ringmasse).
 */
function fassungSkizze(kw = null) {
  const gewinde = [117, 124, 131, 138].map((yy) => `M131 ${yy}l38-4`).join('');
  const raendel = [129, 136, 143, 150, 157, 164, 171].map((xx) => `M${xx} 219.5v8`).join('');
  return `<svg class="ls-skizze-bild" viewBox="0 0 420 396" role="img" aria-labelledby="ls-skizze-titel ls-skizze-text">
<title id="ls-skizze-titel">Skizze: So sitzt der Schirm auf der Fassung</title>
<desc id="ls-skizze-text">Von oben nach unten: Fassung E27 mit Außengewinde am Kabel, der Schirm im Schnitt mit seinem flachen Ring${kw ? ` und dem glatten Loch von ${kw.loch} mm` : ''}, darunter der Schraubring und das LED-Leuchtmittel.</desc>
<path class="ls-sk-achse" d="M150 145V262"/>
<path class="ls-sk-raum" d="M100 185.5C66 190 36 246 30 372A120 10 0 0 0 270 372C264 246 234 190 200 185.5Z"/>
<ellipse class="ls-sk-fein" cx="150" cy="372" rx="120" ry="10"/>
<path class="ls-sk-linie" d="M150 0V44"/>
<path class="ls-sk-teil" d="M136 66c0-14 6-22 14-22s14 8 14 22z"/>
<rect class="ls-sk-teil" x="126" y="66" width="48" height="34" rx="3"/>
<rect class="ls-sk-teil" x="118" y="100" width="64" height="9" rx="2"/>
<rect class="ls-sk-teil" x="131" y="109" width="38" height="36"/>
<path class="ls-sk-fein" d="${gewinde}"/>
<path class="ls-sk-wand" d="M100 185.5C66 190 36 246 30 372M200 185.5C234 190 264 246 270 372"/>
<path class="ls-sk-schnitt" d="M98 182h32v7H98zM170 182h32v7h-32z"/>
<rect class="ls-sk-teil" x="121" y="216" width="58" height="15" rx="3"/>
<path class="ls-sk-fein" d="${raendel}"/>
<rect class="ls-sk-teil" x="137" y="262" width="26" height="20" rx="2"/>
<path class="ls-sk-fein" d="M137 269l26-3M137 276l26-3"/>
<path class="ls-sk-teil" d="M137 282c0 12-17 20-17 44a30 30 0 0 0 60 0c0-24-17-32-17-44z"/>
<path class="ls-sk-hin" d="M178 83h36M203 182l20-16h9M181 223.5h95M265 288h13M181 326h95"/>
<g class="ls-sk-schrift">
<text x="220" y="80">Fassung E27</text><text x="220" y="99">mit Außengewinde</text>
<text x="238" y="171">Ring des Schirms</text>${kw ? `<text x="238" y="190">glattes Loch, ${kw.loch} mm</text>` : ''}
<text x="282" y="228.5">Schraubring</text>
<text x="284" y="293">Schirm</text>
<text x="282" y="331">LED-Leuchtmittel</text>
</g>
</svg>`;
}

/** Regler-Zeile: Beschriftung, Ausgabe und input[type=range]; Bereich, Schritt, Wert und aria-valuetext setzt das Skript */
const regler = (id, name) => `<div class="ls-regler" id="ls-${id}-zeile">
<div class="ls-regler-kopf"><label for="ls-${id}">${esc(name)}</label><output id="ls-${id}-wert" for="ls-${id}">–</output></div>
<input type="range" id="ls-${id}">
</div>`;

/**
 * Seite /lampen. farben = Farben des Shops wie /api/colors (oeffentlicheFarben() im Server), stl = dürfen Druckdateien geladen werden
 * (settings.shop.stlDownload), kontaktMail = Adresse, unter der wir Anfragen beantworten (leer → Verweis aufs Impressum).
 * masse = Zahlen für die Texte (Vorgabe: kennwerte() aus der Geometrie; null → Sätze ohne Zahl — das nutzt nur der Test).
 * preis = Lampen – Preisschätzung: null (aus — dann steht nirgends ein Preis, auch nicht in #ls-daten) oder lampenPreisSeite():
 *   { werte, ideen, ust, versandHtml } → Rechenwerte und Ideen-Gewichte in #ls-daten.preis, leere Behälter #ls-preis (Schirm-Überblick),
 *   #ls-anfrage-preis (Formular) und #ls-ideen-preis (unter den Ideen), die seite.js füllt; Punkt „Preis noch offen“ unter „Gut zu wissen“.
 */
export function lampenSeite({ base = '', zeichen = '', jahr = new Date().getFullYear(), mitSets = true, kontaktMail = '', farben = [], stl = false, masse = kennwerte(), durchbrochen = DURCHBROCHEN, preis = null } = {}) {
  const kw = masse && typeof masse === 'object' ? masse : null;
  const mail = String(kontaktMail || '').trim();
  const mailLink = mail ? `<a href="mailto:${esc(mail)}">${esc(mail)}</a>` : '';
  const kontaktSatz = mail ? `Schreib uns einfach an ${mailLink}.` : 'Unsere Kontaktdaten stehen im <a href="/impressum">Impressum</a>.';
  const mitHero = heroDa();
  const bilder = ideenBilder();
  const daten = { farben: farbListe(farben), stl: stl === true, bilder: bilder.aus, bilderAn: bilder.an };
  // Lampen – Preisschätzung: nur mit Rechenwerten (Schätzung eingeschaltet); Hinweise im Wortlaut der Vasenpreise (Steuer · Versand)
  const mitPreis = !!(preis && typeof preis === 'object' && preis.werte && typeof preis.werte === 'object');
  if (mitPreis) daten.preis = { werte: preis.werte, ideen: preis.ideen && typeof preis.ideen === 'object' ? preis.ideen : {} };
  const preisHinweise = mitPreis ? [esc(preis.ust), String(preis.versandHtml || '')].filter(Boolean).join(' · ') : '';
  const preisKasten = mitPreis ? `
<div class="ls-preis" id="ls-preis" hidden>
<p class="ls-preis-zeile">Preisschätzung: <strong id="ls-preis-wert"></strong></p>
<p class="ls-preis-klein">Unverbindlich – bestellen kannst du die Schirme noch nicht.${preisHinweise ? `<br>${preisHinweise}` : ''}</p>
</div>` : '';

  const einstieg = `<section class="ls-einstieg" id="ls-einstieg" aria-labelledby="ls-titel">
<div class="raster ls-einstieg-in">
<div class="ls-einstieg-text">
<p class="eyebrow ls-marke">Vorschau · noch nicht bestellbar</p>
<h1 id="ls-titel">Licht, das du formst.</h1>
<p class="ls-lead">Wir arbeiten an Lampenschirmen aus dem 3D-Drucker. Hier kannst du schon ausprobieren, wie deiner aussehen könnte: Form, Oberfläche und Farbe wählen, Licht anknipsen und zusehen, wie er leuchtet.</p>
<div class="knopfreihe">
<a class="btn btn-primaer" href="#ls-konfigurator">Schirm gestalten</a>
<a class="btn btn-umriss" href="#ls-ideen">Ideen ansehen</a>
</div>
<p class="ls-klein">Kaufen kannst du die Schirme noch nicht. Gefällt dir einer, freuen wir uns über deine Anfrage.</p>
</div>
<figure class="ls-einstieg-bild">${mitHero
    ? `<img src="${HERO.pfad}"${da(HERO.dateiKlein) ? ` srcset="${HERO.klein} 800w, ${HERO.pfad} 1600w" sizes="(max-width:900px) 100vw, 52vw"` : ''} alt="${esc(HERO.alt)}" width="1600" height="1200" decoding="async" fetchpriority="high"><figcaption class="ls-bildhinweis">${esc(HERO.hinweis)}</figcaption>`
    : lampeGezeichnet()}</figure>
</div>
</section>`;

  const konfigurator = `<section class="ls-abschnitt weiss ls-konf" id="ls-konfigurator"${daten.stl ? ' data-stl="1"' : ''} aria-labelledby="ls-konf-titel">
<div class="raster">
<div class="ls-kopfzeile">
<p class="eyebrow">Konfigurator</p>
<h2 id="ls-konf-titel">Gestalte deinen Schirm.</h2>
<p class="ls-lead ls-nur-js">Wähl Form, Oberfläche und Farbe, dreh den Schirm mit Maus, Finger oder Pfeiltasten – und schalte das Licht an.</p>
</div>
<noscript><div class="ls-ohne-js"><p><strong>Der Konfigurator braucht JavaScript.</strong> Schalte es in deinem Browser ein, um Schirme zu gestalten und in 3D anzusehen. Du möchtest uns lieber gleich sagen, was du dir vorstellst? ${kontaktSatz}</p></div></noscript>
<div class="ls-werkbank ls-nur-js">
<div class="ls-buehne-spalte">
<div class="ls-buehne-rahmen">
<div class="ls-buehne" id="ls-buehne"></div>
<p class="ls-buehne-status" id="ls-buehne-status" role="status"></p>
<div class="ls-buehne-leiste">
<button type="button" class="ls-schalter" id="ls-licht" aria-pressed="false"><span class="ls-schalter-bahn" aria-hidden="true"></span>Licht</button>
<div class="ls-wahl" id="ls-modus" role="group" aria-label="Aufstellung">
<button type="button" data-modus="haengend" aria-pressed="true">Hängend</button>
<button type="button" data-modus="stehend" aria-pressed="false">Stehend</button>
</div>
</div>
</div>
</div>
<div class="ls-bedienung">
<div class="ls-gruppe" role="group" aria-labelledby="ls-t-form" aria-describedby="ls-form-hinweis">
<h3 class="ls-gruppe-titel" id="ls-t-form">Form</h3>
<div class="ls-kacheln" id="ls-formen"></div>
<p class="ls-hinweis" id="ls-form-hinweis"></p>
</div>
<div class="ls-gruppe" role="group" aria-labelledby="ls-t-groesse">
<h3 class="ls-gruppe-titel" id="ls-t-groesse">Größe</h3>
${regler('d', 'Durchmesser')}
${regler('h', 'Höhe')}
${regler('stufen', 'Stufen')}
</div>
<div class="ls-gruppe" role="group" aria-labelledby="ls-t-oberflaeche" aria-describedby="ls-oberflaeche-hinweis">
<h3 class="ls-gruppe-titel" id="ls-t-oberflaeche">Oberfläche</h3>
<div class="ls-familien" id="ls-oberflaechen"></div>
<p class="ls-hinweis" id="ls-oberflaeche-hinweis"></p>
</div>
<div class="ls-gruppe" id="ls-feinschliff" role="group" aria-labelledby="ls-t-fein">
<h3 class="ls-gruppe-titel" id="ls-t-fein">Feinschliff</h3>
${regler('anzahl', 'Anzahl')}
${regler('tiefe', 'Tiefe')}
${regler('drall', 'Drall')}
${regler('dichte', 'Dichte')}
</div>
<div class="ls-gruppe" role="group" aria-labelledby="ls-t-farbe">
<h3 class="ls-gruppe-titel" id="ls-t-farbe">Farbe</h3>
<div class="ls-farben" id="ls-farben"></div>
<p class="ls-hinweis" id="ls-farbe-hinweis" aria-live="polite"></p>
</div>
<div class="ls-fazit" role="group" aria-labelledby="ls-t-fazit">
<p class="eyebrow" id="ls-t-fazit">Dein Schirm</p>
<p class="ls-zusammen" id="ls-zusammen"></p>
<p class="ls-masse" id="ls-masse"></p>
<div class="ls-check" id="ls-check"></div>${preisKasten}
<div class="ls-knoepfe">
<a class="btn btn-primaer" id="ls-anfragen" href="#ls-anfrage">Diesen Schirm anfragen</a>
<div class="ls-knoepfe-neben">
<button type="button" class="btn btn-umriss" id="ls-teilen">Link teilen</button>${daten.stl ? `
<button type="button" class="btn btn-umriss" aria-describedby="ls-stl-hinweis" id="ls-stl">STL laden</button>` : ''}
</div>
</div>
<p class="ls-meldung" id="ls-meldung" role="status"></p>
<p class="ls-klein">Vorschau · noch nicht bestellbar. Mit einer Anfrage zeigst du uns, welcher Schirm dir gefällt.</p>${daten.stl ? `
<p class="ls-klein" id="ls-stl-hinweis">STL ist die Druckdatei für den eigenen 3D-Drucker. Die Datei ist berechnet, probegedruckt haben wir noch nicht – Maße und Details können sich noch ändern. Nur für LED-Leuchtmittel.</p>` : ''}
</div>
</div>
</div>
</div>
</section>`;

  const ideen = `<section class="ls-abschnitt" id="ls-ideen" aria-labelledby="ls-ideen-titel">
<div class="raster">
<div class="ls-kopfzeile">
<p class="eyebrow">Inspiration</p>
<h2 id="ls-ideen-titel">Ideen zum Anknipsen.</h2>
<p class="ls-lead ls-nur-js">Ein paar Schirme, die uns selbst gefallen. Tipp einen an – er landet im Konfigurator, und du machst deinen eigenen daraus.</p>${bilder.aus.length ? '\n<p class="ls-hinweis ls-nur-js" id="ls-ideen-hinweis">3D-Darstellungen, keine Fotos.</p>' : ''}
</div>
<div class="ls-ideen ls-nur-js" id="ls-inspiration"></div>${mitPreis ? `
<p class="ls-klein ls-nur-js" id="ls-ideen-preis" hidden>Preise: unverbindliche Schätzungen wie im Konfigurator – bestellen kannst du die Schirme noch nicht.${preisHinweise ? ` ${preisHinweise}` : ''}</p>` : ''}
<noscript><div class="ls-ohne-js"><p>Unsere Ideen erscheinen hier, sobald JavaScript eingeschaltet ist.</p></div></noscript>
</div>
</section>`;

  // KENNWERT: Lochmaß, Ring außen und Dicke (kw, aus KENNWERTE) samt Gewindemaß der Fassung (GEWINDE_E27). Die Maße sind abgeleitet —
  // nichts als „genormt“ oder „passt auf jede Fassung“ ausgeben, keine Marke nennen. E14 lassen wir weg (recherche.md, 1.).
  const ringmasse = kw ? `
<dl class="ls-ringmasse">
<div><dt>Loch, glatt</dt><dd>${esc(kw.loch)} mm</dd></div>
<div><dt>Ring außen</dt><dd>${esc(kw.ringD)} mm</dd></div>
<div><dt>Ringdicke</dt><dd>${esc(kw.ringDicke)} mm</dd></div>
</dl>` : '';
  const fassung = `<section class="ls-abschnitt weiss" id="ls-fassung" aria-labelledby="ls-fassung-titel">
<div class="raster ls-fassung-in">
<div class="ls-skizze">${fassungSkizze(kw)}</div>
<div class="ls-fassung-text">
<p class="eyebrow">Einheitsfassung</p>
<h2 id="ls-fassung-titel">Eine Fassung für alle.</h2>
<p class="ls-lead">Egal welche Form: Jeder Schirm hat oben denselben flachen Ring mit einem glatten Loch. Damit sitzt er auf einer E27-Fassung mit Außengewinde – gehalten vom Schraubring der Fassung.</p>${ringmasse}
<ol class="ls-schritte" role="list">
<li><h3>Schraubring ab</h3><p>Strom aus, Leuchtmittel heraus. Dann den Schraubring von der Fassung drehen.</p></li>
<li><h3>Schirm aufsetzen</h3><p>Schieb den Schirm mit seinem Ring über das Gewinde der Fassung.</p></li>
<li><h3>Schraubring fest</h3><p>Dreh den Schraubring wieder auf, bis der Schirm fest sitzt. Der Schirm selbst hat kein Gewinde – er wird zwischen Fassung und Schraubring geklemmt.</p></li>
</ol>
<p class="ls-anmerkung">Du brauchst dafür eine E27-Fassung mit Außengewinde und Schraubring, zum Beispiel an einem Pendelkabel oder einem Leuchtenfuß.${kw ? ` Das Gewinde misst außen etwa ${esc(kw.gewinde)} mm, das Loch im Ring ${esc(kw.loch)} mm.` : ''} Fassungen mit glattem Mantel passen nicht – dort hält kein Schraubring.</p>
<p class="ls-anmerkung">Die Maße haben wir von gängigen Fassungen abgeleitet. Ob der Ring überall gut sitzt, prüfen wir noch an echten Fassungen – bis dahin können sich Maße und Details ändern.</p>
</div>
</div>
</section>`;

  // KENNWERT: Leuchtmittel (Durchmesser, ab welcher Schirmhöhe es verschwindet), Wandstärke, Überhang und größte Maße kommen aus kw.
  // Eine Watt-Grenze gibt es bewusst nicht (keine belastbare Quelle — erst nach eigenen Dauertests), das Material ist noch offen.
  // Wortlaut der ersten vier Punkte nach recherche.md, 2. („Für die Texte“) — glätten ja, Inhalt nicht erweitern.
  // „Viele auch oben neben der Fassung“: Formen, deren Wand direkt am Ring beginnt, haben dort eine Vollscheibe statt offener Felder
  // (KENNWERTE.VOLLSCHEIBE_BIS) — „jeder Schirm bleibt an der Fassung offen“ wäre für sie falsch.
  const punkte = [
    ['Nur der Schirm', 'Unsere Lampenschirme sind reine Schirme: Fassung, Kabel und Leuchtmittel gehören nicht dazu.'],
    // Lampen – Preisschätzung: nur, wenn der Konfigurator eine zeigt
    ...(mitPreis ? [['Preis noch offen', 'Die Preisschätzung im Konfigurator ist unverbindlich. Sie richtet sich nach dem berechneten Gewicht deines Schirms und nach seiner Oberfläche. Den Preis legen wir erst fest, wenn du die Schirme bestellen kannst.']] : []),
    ['Nur mit LED, noch ohne Wattzahl', 'Wir planen die Schirme ausschließlich für LED-Leuchtmittel mit E27-Sockel. Glüh- und Halogenlampen werden für gedruckten Kunststoff zu heiß. Welche LED-Leistung wir freigeben, legen wir erst nach eigenen Dauertests mit Temperaturmessung fest. Bis dahin nennen wir keine Wattzahl.'],
    ['Material noch offen', 'Welches Material es wird (PLA oder PETG), entscheiden wir nach unseren Dauertests. Der Kunststoff ist nicht flammhemmend.'],
    ['Platz und Luft', `Innen ist Platz für ein LED-Leuchtmittel in der üblichen Birnenform${kw ? ` (${kw.lampeD} mm Durchmesser). In Schirmen unter etwa ${kw.lampenEnde} mm Höhe` : '. In niedrigen Schirmen'} schaut es unten ein Stück heraus. Jeder Schirm bleibt unten offen, viele auch oben neben der Fassung.`],
    ['Hell leuchtet, dunkel lenkt', `Durch helle Farben scheint das Licht hindurch, der ganze Schirm leuchtet. Dunkle Farben lassen kaum Licht durch – es fällt dann nur aus der Öffnung${durchbrochen ? ' und bei durchbrochenen Mustern durch die Lücken' : ''}. Wie stark eine Farbe leuchtet, schätzen wir bisher nur; gemessen ist es noch nicht.`],
    // Nur wenn der Katalog durchbrochene Oberflächen hat: ehrlich sagen, dass man durch die Öffnungen das Leuchtmittel sieht und dass
    // das Lichtmuster vom Leuchtmittel abhängt (klar zeichnet, matt streut) — eine Beobachtung, kein Versprechen; nur LED.
    ...(durchbrochen ? [['Offene Muster', 'Bei durchbrochenen Mustern siehst du das Leuchtmittel durch die Öffnungen. Wie scharf das Lichtmuster an Wand und Decke wird, hängt vom Leuchtmittel ab: Klare LED-Leuchtmittel (Filament) zeichnen deutlich, matte weich.']] : []),
    ['Schicht für Schicht', `Jeder Schirm entsteht einzeln im 3D-Drucker.${kw ? ` Die Wand ist je nach Oberfläche etwa ${kw.wandVon} bis ${kw.wandBis} mm stark.` : ''} Die feinen Linien der Schichten gehören dazu – im Licht sieht man sie besonders gut.`],
    ['Ohne Stützen druckbar', `Der Konfigurator rechnet nach, ob sich dein Schirm ohne Stützen drucken lässt:${kw ? ` Keine Fläche und keine Kante hängt mehr als ${kw.ueberhang}° über.` : ' Nichts hängt zu weit über.'} Das ist berechnet – probegedruckt haben wir noch nicht. Stößt ein Regler an eine Grenze, liegt es daran – oder am Platz im Drucker${kw ? `: Wir planen mit höchstens ${kw.bauD} mm Durchmesser und ${kw.bauH} mm Höhe` : ''}.`],
    // Nur solange der Konfigurator den Knopf „STL laden“ (#ls-stl) wirklich anbietet
    ...(daten.stl ? [['Selbst drucken', 'Du hast einen eigenen 3D-Drucker? Im Konfigurator kannst du die Druckdatei (STL) deines Schirms laden. Die Datei ist berechnet, probegedruckt haben wir noch nicht – Maße und Details können sich noch ändern. Auch dein eigener Druck ist nur für LED-Leuchtmittel gedacht: Glüh- und Halogenlampen werden für gedruckten Kunststoff zu heiß.']] : []),
  ];
  const wissen = `<section class="ls-abschnitt" id="ls-wissen" aria-labelledby="ls-wissen-titel">
<div class="raster">
<div class="ls-kopfzeile">
<p class="eyebrow">Hinweise</p>
<h2 id="ls-wissen-titel">Gut zu wissen.</h2>
</div>
<div class="ls-wissen-liste">
${punkte.map(([t, s]) => `<div class="ls-wissen-punkt"><h3>${esc(t)}</h3><p>${esc(s)}</p></div>`).join('\n')}
</div>
</div>
</section>`;

  // Datenschutz-Zeile im Wortlaut des Anfrage-Dialogs der Startseite (#anfrage-modal in public/index.html), Grenzen der Felder wie dort
  const anfrage = `<section class="ls-abschnitt weiss" id="ls-anfrage" aria-labelledby="ls-anfrage-titel">
<div class="raster ls-anfrage-in">
<div class="ls-anfrage-text">
<p class="eyebrow">Anfrage</p>
<h2 id="ls-anfrage-titel">Diesen Schirm anfragen.</h2>
<p class="ls-lead">Dir gefällt ein Schirm? Schreib uns – wir melden uns per E-Mail bei dir. Bestellen kannst du noch nicht, und deine Anfrage verpflichtet dich zu nichts.</p>
<p class="ls-anmerkung ls-nur-js">Tipp im Konfigurator auf „Diesen Schirm anfragen“ – dann steht dein Schirm schon in der Nachricht.</p>
</div>
<div class="ls-anfrage-form">
<noscript><div class="ls-ohne-js"><p><strong>Das Formular braucht JavaScript.</strong> ${kontaktSatz}</p></div></noscript>
<form class="ls-formular ls-nur-js" id="ls-formular" novalidate>
<p class="ls-hinweis" id="ls-pflicht">Wir brauchen alle drei Angaben: Name, E-Mail und Nachricht.</p>
<div class="ls-feldpaar">
<div class="ls-feld"><label for="ls-name">Name</label><input type="text" id="ls-name" name="name" required minlength="2" maxlength="80" autocomplete="name" enterkeyhint="next"></div>
<div class="ls-feld"><label for="ls-email">E-Mail</label><input type="email" id="ls-email" name="email" required maxlength="254" autocomplete="email" placeholder="du@example.de" enterkeyhint="next"></div>
</div>
<div class="ls-feld"><label for="ls-nachricht">Nachricht</label><textarea id="ls-nachricht" name="nachricht" required maxlength="3000" rows="7" placeholder="Welcher Schirm gefällt dir – und wofür ist er gedacht?"></textarea></div>
<div class="ls-falle" aria-hidden="true"><label>Website <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
<p class="ls-recht">Wir nutzen deine Angaben nur, um deine Anfrage zu beantworten – mehr dazu in der <a href="/datenschutz#anfrage" target="_blank" rel="noopener">Datenschutzerklärung</a>.${mail ? ` Lieber direkt? Schreib an ${mailLink}.` : ''}</p>
<p class="ls-form-meldung" id="ls-form-meldung" role="alert" hidden></p>
${mitPreis ? '<p class="ls-hinweis ls-anfrage-preis" id="ls-anfrage-preis" hidden></p>\n' : ''}<div class="ls-form-knopf"><button type="submit" class="btn btn-primaer">Anfrage senden</button></div>
</form>
<div class="ls-fertig" id="ls-fertig" tabindex="-1" hidden>
<h3>Anfrage gesendet</h3>
<p id="ls-fertig-text" role="status"></p>
<p><a href="#ls-konfigurator">Zurück zum Konfigurator</a></p>
</div>
</div>
</div>
</section>`;

  const inhalt = `${einstieg}
${konfigurator}
${ideen}
${fassung}
${wissen}
${anfrage}
<script type="application/json" id="ls-daten">${jsonImSkript(daten)}</script>
<script type="module" src="/lampen/js/seite.js"></script>`;

  // Ohne JavaScript verschwindet die Bedienung (sie täte nichts); three.js wird bewusst nicht vorgeladen — das holt seite.js bei Bedarf.
  // Die Import-Map (muss vor dem ersten Modul stehen) löst nur den Namen 'three' auf, den OrbitControls und RoomEnvironment aus
  // public/vendor benutzen — auf DIESELBE Adresse, die auch die Bühne lädt (/vendor/three.module.js): eine three.js-Instanz, einmal geladen.
  const kopf = '<link rel="stylesheet" href="/lampen/lampen.css">\n<script type="importmap">{ "imports": { "three": "/vendor/three.module.js" } }</script>\n<noscript><style>.ls-nur-js{display:none!important}.ls-konf>.raster{display:block!important}</style></noscript>';
  const bild = mitHero && base ? { url: `${base}${HERO.pfad}`, alt: HERO.alt } : null;
  return rahmen({ slug: 'lampen', titel: TITEL, beschreibung: BESCHREIBUNG, base, zeichen, jahr, mitSets, inhalt, bild, robots: 'noindex, follow', kopf });
}
