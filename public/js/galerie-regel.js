// formsam — Entwürfe-Galerie: Regel „Position entspricht unverändert dem Galerie-Entwurf“ — eine Quelle für Browser (js/galerie.js:
// hängt die galerieId nur an unveränderte Positionen) und Server (server.js galerieZeile: setzt line.galerie verbindlich). Reine Rechnung
// ohne DOM und ohne Abhängigkeiten, damit server.js die Datei wie public/js/pricing.js mitbenutzen kann.
//
// Verglichen wird die Konfiguration wie ein Design-Code (dieselben Felder, Zahlen auf 3 Nachkommastellen, Texte bis 40 Zeichen), aber
// ohne Angaben, die an der gedruckten Vase nichts ändern: Gravur-Einstellungen ohne sichtbaren Gravurtext, Schriftfarbe ohne Farbschrift,
// Richtungswechsel ohne Wellenfluss/Zickzack-Verlauf, eigene Silhouette bei einer festen Grundform, Untersetzer bei Vasen. Fehlende Felder
// gelten mit dem Standardwert des Konfigurators (KONF_STANDARD) — ein Design-Code aus der Formenwelt und derselbe Entwurf nach dem Laden
// im Konfigurator sind so gleich, eine geänderte Farbe, Form, Größe, Gravur oder ein anderes Muster nicht.

/** Standardwerte des Konfigurators (public/js/geometry.js DEFAULTS, Rand „glatt“), die ein Design-Code weglassen darf */
export const KONF_STANDARD = Object.freeze({
  rim: 'glatt', twist: 0, flow: 'spirale', flowWaves: 3, text: '', textSize: 7, textPos: 0.55, textStyle: 'gestanzt', font: 'helvetiker', saucer: false,
});
/** Felder eines Design-Codes (server.js DESIGN_KEYS — gleiche Reihenfolge) */
export const DESIGN_FELDER = ['product', 'preset', 'height', 'width', 'pattern', 'ribs', 'depth', 'twist', 'flow', 'flowWaves',
  'text', 'textSize', 'textPos', 'font', 'textStyle', 'textColor', 'saucer', 'customPoints', 'color', 'rim'];
const GRAVUR_FELDER = ['text', 'textSize', 'textPos', 'textStyle', 'font', 'textColor'];
/** Gravurtext, wie ihn die Druckdatei trägt (wie gravurSichtbar in server.js / gravurText in pricing.js) */
const gravurSichtbar = (t) => String(t ?? '').slice(0, 200).replace(/\u00ad/g, '-').replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, '').trim();
const istObjekt = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * Konfiguration für den Vergleich: Standardwerte ergänzt, wirkungslose Angaben entfernt. farbe = Farb-ID der Position (Warenkorb-Zeilen
 * tragen sie in item.color; fehlt sie, gilt config.color).
 */
export function vergleichsConfig(cfg, farbe) {
  const c = { ...KONF_STANDARD, ...(istObjekt(cfg) ? cfg : {}) };
  if (typeof farbe === 'string' && farbe) c.color = farbe;
  if (c.preset !== 'eigene') delete c.customPoints;
  if (!gravurSichtbar(c.text)) for (const k of GRAVUR_FELDER) delete c[k];
  else if (c.textStyle !== 'farbe') delete c.textColor;
  if (c.flow !== 'fluss' && c.flow !== 'zick') delete c.flowWaves;
  if (c.product !== 'eierbecher') delete c.saucer;
  return c;
}

/** Vergleichsschlüssel (Text) einer Konfiguration — gleich ⇔ dieselbe Vase. Unsinnige Werte ergeben einen Schlüssel, der zu nichts passt. */
export function galerieSig(cfg, farbe) {
  const c = vergleichsConfig(cfg, farbe);
  const out = [];
  for (const k of DESIGN_FELDER) {
    let v = c[k];
    if (v === undefined || v === null || v === '' || v === false) continue;
    if (k === 'rim' && v === 'glatt') continue;
    if (k === 'customPoints') {
      if (!Array.isArray(v)) continue;
      v = v.slice(0, 40).map((pt) => {
        const t = Array.isArray(pt) ? pt[0] : pt?.t, r = Array.isArray(pt) ? pt[1] : pt?.r;
        return [Math.round((Number(t) || 0) * 1000) / 1000, Math.round((Number(r) || 0) * 1000) / 1000];
      });
    } else if (typeof v === 'number') v = Math.round(v * 1000) / 1000;
    else if (typeof v === 'string') v = v.slice(0, 40);
    else if (typeof v !== 'boolean') continue;
    out.push([k, v]);
  }
  return JSON.stringify(out);
}

/** Gleiche Vase? (a = Position, b = Konfiguration des Galerie-Entwurfs) */
export const gleicherEntwurf = (a, farbeA, b) => galerieSig(a, farbeA) === galerieSig(b);

/**
 * Schlüssel nur der Form (ohne Farbe und Schriftfarbe): gleich ⇔ dieselbe Vase in einer anderen Farbe. Kein Ausschlussgrund — der Admin
 * sieht bei der Moderation „⚠️ Gleiche Form wie …, andere Farbe“ (ein bloß umgefärbter fremder oder formsam-Entwurf ist kein eigener).
 */
export const formSig = (cfg) => galerieSig({ ...(istObjekt(cfg) ? cfg : {}), color: '', textColor: '' });

/**
 * Karten „Beliebte Designs“ (js/ss-designs.js): die ersten n Entwürfe der Galerie-Reihenfolge, aber nur bestellbare Farben vorn. Ein
 * Entwurf, den man so nicht bestellen kann (Farbe nur auf Anfrage oder nicht mehr im Shop — bestellbar(e) entscheidet), weicht an seinem
 * Platz der ersten noch nicht gezeigten bestellbaren Variante derselben Form (formSig: gleiche Vase, andere Farbe) und entfällt dann (die
 * Form steht ja schon da); gibt es keine, rückt er ans Ende. Ist gar nichts bestellbar (z. B. Farben noch nicht geladen), bleibt die
 * Reihenfolge, wie sie ist. → neue Liste (höchstens n)
 */
export function kartenAuswahl(alle, n, bestellbar) {
  const liste = Array.isArray(alle) ? alle.filter(Boolean) : [];
  const ok = new Map(liste.map((e) => [e, !!bestellbar(e)]));
  const sigs = new Map();
  const sig = (e) => { if (!sigs.has(e)) sigs.set(e, formSig(e.config)); return sigs.get(e); };
  const gezeigt = new Set(), vorn = [], hinten = [];
  for (const e of liste) {
    if (vorn.length >= n) break;
    if (gezeigt.has(e)) continue;
    const statt = ok.get(e) ? e : liste.find((x) => ok.get(x) && !gezeigt.has(x) && sig(x) === sig(e));
    if (statt) { vorn.push(statt); gezeigt.add(statt); } else hinten.push(e);
  }
  return [...vorn, ...hinten].slice(0, Math.max(0, n));
}
