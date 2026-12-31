#!/usr/bin/env node
// test-lampen-produkt.mjs — Prüft den Lampenschirm als Produkt (public/js/lampen-produkt.js) ohne Server und ohne Browser
//
//   node tools/test-lampen-produkt.mjs
//
// Geprüft: Tabellen = FORMEN/OBERFLAECHEN aus lampen-geometrie.js (Namen, Familien, Regler), Kurzform = kodiere(), Gewichtsschätzung
// gegen gebaute 3D-Modelle, Preisregel (Vorgabewerte, Rundung, Mindestpreis, Preise der Ideen), Preiswerte prüfen und laden, Prüfung
// der Kasse (pruefeLampe, pruefePositionen: nur normalisierte Konfigurationen), pricing.js partsWith (Farbaufpreis, keine Aktion),
// Beschriftung, Druckschätzung, Produkthinweise (LED-Grenze überall gleich). Exit 0 = alles bestanden.
import * as L from '../public/js/lampen-produkt.js';
import * as G from '../public/lampen/js/lampen-geometrie.js';
import * as P from '../public/js/pricing.js';
import { pruefeLampe, pruefePositionen } from '../lib/eingaben.js';
import { druckSchaetzung } from '../public/js/druck-schaetzung.js';
import * as H from '../lib/produkthinweise.js';
import { kurzBezeichnung } from '../lib/finanzen.js';

let pass = 0, fail = 0;
const check = (cond, label, extra) => {
  if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`, extra !== undefined ? JSON.stringify(extra).slice(0, 500) : ''); }
};
const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ids = (o) => Object.keys(o);

console.log('\n— Tabellen = Katalog der Geometrie');
check(gleich(ids(L.LAMPEN_FORMEN), G.FORMEN.map((f) => f.id)), 'Formen: gleiche Kennungen und Reihenfolge', [ids(L.LAMPEN_FORMEN), G.FORMEN.map((f) => f.id)]);
check(gleich(ids(L.LAMPEN_OBERFLAECHEN), G.OBERFLAECHEN.map((o) => o.id)), 'Oberflächen: gleiche Kennungen und Reihenfolge');
check(G.FORMEN.every((f) => L.LAMPEN_FORMEN[f.id]?.name === f.name), 'Formen: gleiche Namen');
check(G.OBERFLAECHEN.every((o) => L.LAMPEN_OBERFLAECHEN[o.id]?.name === o.name && L.LAMPEN_OBERFLAECHEN[o.id]?.familie === o.familie), 'Oberflächen: gleiche Namen und Familien');
check(G.OBERFLAECHEN.every((o) => gleich(ids(o.regler || {}).filter((k) => o.regler[k]).sort(), ids(L.LAMPEN_OBERFLAECHEN[o.id].regler).sort())), 'Oberflächen: gleiche Regler',
  G.OBERFLAECHEN.map((o) => [o.id, ids(o.regler || {}), ids(L.LAMPEN_OBERFLAECHEN[o.id].regler)]));
check(G.OBERFLAECHEN.every((o) => ids(o.regler || {}).every((k) => !o.regler[k]?.name || L.LAMPEN_OBERFLAECHEN[o.id].regler[k] === o.regler[k].name)), 'Regler mit eigenem Namen heißen gleich',
  G.OBERFLAECHEN.flatMap((o) => ids(o.regler || {}).filter((k) => o.regler[k]?.name && L.LAMPEN_OBERFLAECHEN[o.id].regler[k] !== o.regler[k].name).map((k) => [o.id, k, o.regler[k].name])));
check(G.FORMEN.every((f) => f.d.min === L.LAMPEN_FORMEN[f.id].dMin && f.h.min === L.LAMPEN_FORMEN[f.id].hMin), 'Formen: kleinste Maße stimmen', G.FORMEN.map((f) => [f.id, f.d, f.h]));

// Viele zufällige, aber feste Konfigurationen (eigener Zufall, damit ein Fehlschlag wiederholbar ist)
let saat = 20261231;
const zufall = () => { saat = (saat * 1103515245 + 12345) % 2147483648; return saat / 2147483648; };
const aus = (l) => l[Math.floor(zufall() * l.length)];
const FARBEN = ['elfenbein', 'graphit', 'salbei', 'terrakotta', 'lavendel', 'kirschrot', 'gold', 'kupfer', 'farbe-7'];
const wuerfel = () => G.normalisiere({ form: aus(G.FORMEN).id, d: 100 + Math.round(zufall() * 160), h: 60 + Math.round(zufall() * 200), stufen: 1 + Math.round(zufall() * 5),
  oberflaeche: aus(G.OBERFLAECHEN).id, anzahl: 4 + Math.round(zufall() * 90), tiefe: Math.round(zufall() * 80) / 10, drall: Math.round(zufall() * 360 - 180), dichte: 1 + Math.round(zufall() * 8) / 2, farbe: aus(FARBEN) });
const VIELE = Array.from({ length: 3000 }, wuerfel);

console.log('\n— Kurzform');
check(VIELE.every((c) => L.lampenKode(c) === G.kodiere(c)), 'lampenKode() = kodiere() für 3000 Schirme', VIELE.filter((c) => L.lampenKode(c) !== G.kodiere(c)).slice(0, 2).map((c) => [L.lampenKode(c), G.kodiere(c)]));
check(VIELE.every((c) => gleich(G.dekodiere(L.lampenKode(c)), c)), 'dekodiere(lampenKode(c)) = c');
check(L.lampenLink(VIELE[0]) === `/lampen?s=${encodeURIComponent(G.kodiere(VIELE[0]))}#ls-konfigurator`
  && L.lampenLink(VIELE[0], 'anfrage') === `/lampen?s=${encodeURIComponent(G.kodiere(VIELE[0]))}#ls-anfrage` && L.lampenLink(null) === '/lampen#ls-konfigurator', 'lampenLink: Adresse des Schirms, springt zum Konfigurator oder zum Formular');

console.log('\n— Gewicht gegen das 3D-Modell');
{
  // Stichprobe: jede Form einmal, jede Oberfläche mindestens einmal (Vorschau-Qualität; die volle Anpassung lief über 845 Schirme)
  const proben = G.FORMEN.flatMap((f, i) => [0, 5, 9].map((v) => G.normalisiere({ ...G.standard(), form: f.id, d: undefined, h: undefined, oberflaeche: G.OBERFLAECHEN[(i + v) % G.OBERFLAECHEN.length].id })))
    .concat(G.INSPIRATIONEN.map((x) => G.normalisiere(x.cfg)));
  const ab = proben.map((c) => { const g = G.baueSchirm(c, { qualitaet: 'vorschau' }).info.gewichtG; return { code: G.kodiere(c), g, s: Math.round(L.lampenGewicht(c)), rel: Math.abs(L.lampenGewicht(c) - g) / g }; });
  const sort = ab.map((x) => x.rel).sort((a, b) => a - b);
  check(sort[Math.floor(sort.length / 2)] <= 0.08, `mittlere Abweichung höchstens 8 % (${(sort[Math.floor(sort.length / 2)] * 100).toFixed(1)} %)`);
  check(sort.at(-1) <= 0.4, `größte Abweichung höchstens 40 % (${(sort.at(-1) * 100).toFixed(1)} %)`, ab.sort((a, b) => b.rel - a.rel).slice(0, 3));
}
check(L.lampenGewicht(null) === 0 && L.lampenGewicht({ form: '__proto__', oberflaeche: 'glatt', d: 200, h: 200 }) === 0 && L.lampenGewicht({ form: 'kegel', oberflaeche: 'constructor', d: 200, h: 200 }) === 0, 'unbrauchbare Konfiguration → 0 g');

console.log('\n— Preisregel');
const W = L.LAMPEN_PREIS_VORGABE;
const IDEEN = { faltenkegel: 54.9, wellenglocke: 49.9, windrad: 59.9, duenenkugel: 54.9, sanduhr: 54.9, kristall: 49.9, honigwabe: 64.9, zellenlaterne: 64.9, korbtrommel: 74.9, netzkuppel: 59.9, sternenhimmel: 74.9, lichtstreifen: 69.9 };
check(G.INSPIRATIONEN.every((x) => L.lampenPreis(G.normalisiere(x.cfg), W) === IDEEN[x.id]), 'Preise der zwölf Ideen', G.INSPIRATIONEN.map((x) => [x.id, L.lampenPreis(G.normalisiere(x.cfg), W), IDEEN[x.id]]));
{
  const preise = VIELE.map((c) => L.lampenPreis(c, W));
  check(preise.every((p) => p >= 44.9 && p <= 104.9), `alle Preise zwischen 44,90 und 104,90 € (${Math.min(...preise)}–${Math.max(...preise)})`);
  check(preise.every((p) => /\.9$/.test(String(p))), 'alle Preise enden auf …,90');
  // Kosten wie in der Kalkulation (README „Lampenschirme“): 25 €/kg, 2 min/g zu 0,30 €/h, 15 % Fehldrucke, 3 € Verpackung, 8 € Versand, PayPal 2,99 % + 0,39 €
  const rest = VIELE.map((c, i) => { const g = L.lampenGewicht(c); return preise[i] - ((g * 0.025 + g * 2 / 60 * 0.3) * 1.15 + 3 + 8 + preise[i] * 0.0299 + 0.39); });
  check(Math.min(...rest) >= 25, `nach Material, Druck, Versand und PayPal bleiben mindestens 25 € (${Math.min(...rest).toFixed(2)}–${Math.max(...rest).toFixed(2)} €)`);
  check(VIELE.every((c, i) => L.lampenPreis(JSON.parse(JSON.stringify(c)), JSON.parse(JSON.stringify(W))) === preise[i]), 'nach JSON-Rundreise derselbe Preis (Browser → Server)');
  check(VIELE.every((c) => L.lampenPreis({ ...c, farbe: 'graphit' }, W) === L.lampenPreis(c, W)), 'die Farbe ändert den Grundpreis nicht (Aufpreis kommt aus der Farbe)');
}
check(L.lampenPreis(null, W) === null && L.lampenPreis(VIELE[0], null) === null && L.lampenPreis({ ...VIELE[0], form: 'gibtsnicht' }, W) === null, 'ohne Konfiguration oder Preiswerte → null');
check(L.lampenKleinste().length === 169 && Math.min(...L.lampenKleinste().map((c) => L.lampenPreis(c, W))) === 44.9, 'günstigster Schirm 44,90 € (13 × 13 Varianten)');

console.log('\n— Preiswerte prüfen und laden');
check(gleich(L.lampenPreisPruefen({}).werte, { ...W }), 'leere Eingabe = Vorgabe');
check(gleich(L.lampenPreisPruefen({ grund: '40,555', mindest: 50 }).werte, { ...W, grund: 40.56, mindest: 50 }), 'Text mit Komma, auf Cent gerundet', L.lampenPreisPruefen({ grund: '40,555', mindest: 50 }));
for (const [k, v] of [['grund', -1], ['grund', 'abc'], ['je100g', 201], ['relief', null], ['durchbrochen', ''], ['mindest', 0], ['mindest', NaN], ['grund', {}], ['grund', [5]]]) {
  const r = L.lampenPreisPruefen({ [k]: v });
  check(!r.werte && r.feld === k && /Lampenschirme/.test(r.fehler), `abgelehnt: ${k} = ${JSON.stringify(v)}`, r);
}
check(!!L.lampenPreisPruefen([]).fehler && !!L.lampenPreisPruefen(null).fehler, 'Liste und null abgelehnt');
check(gleich(L.lampenPreisLaden({ grund: 'kaputt', relief: 7 }), { ...W, relief: 7 }) && gleich(L.lampenPreisLaden(undefined), { ...W }), 'laden: Unbrauchbares → Vorgabe je Feld');

console.log('\n— Prüfung der Kasse');
check(VIELE.every((c) => pruefeLampe(c) === null), 'normalisierte Schirme sind gültig');
const C = G.normalisiere(G.INSPIRATIONEN[0].config);
const muell = [null, [], 'x', {}, { ...C, form: '__proto__' }, { ...C, d: C.d + 1 }, { ...C, d: String(C.d) }, { ...C, d: 9999 }, { ...C, h: NaN }, { ...C, tiefe: 1.234 }, { ...C, extra: 1 }, { ...C, product: 'lampe' },
  { ...C, farbe: 'Ungültig!' }, { ...C, farbe: undefined }, { ...C, anzahl: undefined }, { ...C, oberflaeche: 'glatt' }, { ...C, stufen: 3 }, { ...C, d: [C.d] }];
check(muell.every((c) => pruefeLampe(c) !== null), 'alles andere ist ungültig', muell.filter((c) => pruefeLampe(c) === null));
check(pruefeLampe(C, { color: 'andere' }) === 'farbe', 'Farbe der Position muss die Farbe des Schirms sein');
const pos = (config, rest = {}) => ({ product: 'lampe', config, color: config?.farbe, colorName: 'Farbe', qty: 1, saucer: false, code: null, ...rest });
const farbe = (it) => ({ id: it.color });
check(pruefePositionen([pos(C)], { farbe, schriftfarbe: () => null }) === null, 'pruefePositionen: gültige Position');
check(/^Position 1: ungültige Angabe \(.+\) – bitte entferne sie aus dem Warenkorb und lege den Lampenschirm im Konfigurator neu hinein\.$/.test(pruefePositionen([pos({ ...C, d: 1 })], { farbe, schriftfarbe: () => null })), 'pruefePositionen: verständliche Meldung', pruefePositionen([pos({ ...C, d: 1 })], { farbe, schriftfarbe: () => null }));
check(!!pruefePositionen([pos(null)], { farbe, schriftfarbe: () => null }) && !!pruefePositionen([{ product: 'lampe' }], { farbe, schriftfarbe: () => null }), 'pruefePositionen: ohne Konfiguration abgelehnt');

console.log('\n— pricing.js');
{
  // Farbaufpreis 2,50 € und eine laufende Aktion „auf alles“: Lampenschirme bekommen den Aufpreis, aber keine Aktion (kein Bezugspreis, § 11 PAngV)
  P.setColors([{ id: C.farbe, name: 'Farbe', aufpreis: 2.5, active: true }]);
  P.setPricing({ products: { vase: { single: 24.9, discounts: [] }, eierbecher: { single: 9.9, discounts: [] }, lampe: { ...W, discounts: [] } }, shipping: { flat: 4.9, freeFrom: 39 }, produkte: { eierbecher: false, lampe: true },
    aktionen: [{ id: 'a', name: 'Alles', prozent: 20, produkt: 'alle', muster: null, von: new Date(Date.now() - 864e5).toISOString(), bis: new Date(Date.now() + 864e5).toISOString() }] });
  const it = { product: 'lampe', config: C, color: C.farbe, colorName: 'Farbe', qty: 2 }, t = P.unitParts(it);
  check(t.grund === L.lampenPreis(C, W) && t.farbe === 2.5 && t.groesse === 0 && t.muster === 0, 'Stückpreis = lampenPreis() + Farbaufpreis', t);
  check(t.unit === t.uvp && !t.aktionId && P.aktionMatches({ produkt: 'alle', muster: null, prozent: 20 }, 'lampe') === false, 'keine Aktion auf Lampenschirme', t);
  check(Math.abs((P.linePrice(it).line ?? P.linePrice(it)) - 2 * t.unit) < 0.005, 'zwei Stück = doppelter Preis (kein Mengenrabatt)', P.linePrice(it));
  check(/außer Lampenschirmen/.test(P.aktionScopeLabel({ produkt: 'alle' })), 'Aktion „auf alles“ sagt „außer Lampenschirmen“', P.aktionScopeLabel({ produkt: 'alle' }));
}

console.log('\n— Beschriftung');
const T = G.normalisiere({ form: 'kuppel', d: 220, h: 160, oberflaeche: 'zellen', tiefe: 1.3, dichte: 3, farbe: 'elfenbein' });
check(L.lampenTitel(T) === 'Lampenschirm Kuppel · Zellen' && L.lampenMasse(T) === 'Ø 220 × 160 mm', 'Titel und Maße');
check(L.lampenText(T) === 'Lampenschirm Kuppel · Zellen · Ø 220 × 160 mm · Relief 1,3 mm · Dichte Stufe 3', 'ganzer Text', L.lampenText(T));
check(VIELE.every((c) => !/undefined|NaN|null|\[object/.test(L.lampenText(c)) && L.lampenText(c).length <= 160), 'kein undefined/NaN, höchstens 160 Zeichen', VIELE.map((c) => L.lampenText(c)).sort((a, b) => b.length - a.length)[0]);
check(kurzBezeichnung({ product: 'lampe', config: T }) === 'Lampenschirm Kuppel · Zellen · Ø 220 × 160 mm', 'Finanzen: kurze Bezeichnung', kurzBezeichnung({ product: 'lampe', config: T }));
{
  const eins = druckSchaetzung({ product: 'lampe', config: T, qty: 1 }, {}), drei = druckSchaetzung({ product: 'lampe', config: T, qty: 3 }, {});
  check(eins.grams > 80 && eins.grams < 250 && eins.minutes > 120 && Math.abs(drei.grams - 3 * eins.grams) < 3, 'Druckschätzung: Gramm und Minuten je Stück', { eins, drei });
}

console.log('\n— Produkthinweise');
const texte = Object.values(H.BESCHAFFENHEIT_LAMPE_TEXTE);
check(!!H.BESCHAFFENHEIT_LAMPE_TEXTE[H.BESCHAFFENHEIT_LAMPE_FASSUNG], 'aktuelle Fassung der Vereinbarung gibt es');
check([L.LAMPEN_HINWEIS, L.LAMPEN_HINWEIS_KURZ, H.BESCHAFFENHEIT_LAMPE_TEXTE[H.BESCHAFFENHEIT_LAMPE_FASSUNG], H.HINWEIS.lampeLicht].every((t) => new RegExp(`\\b${L.LAMPEN_LED_WATT}\\sW`).test(t)), `LED-Grenze ${L.LAMPEN_LED_WATT} W steht überall gleich`);
check(texte.every((t) => /nicht flammhemmend/.test(t) && /LED/.test(t) && /Fassung und Leuchtmittel/.test(t)), 'Vereinbarung nennt LED, Kunststoff, Lieferumfang');
const vase = { product: 'vase', config: {} }, lampe = { product: 'lampe', config: T };
check(gleich(H.beschaffenheitNoetig([vase]), { vase: true, lampe: false }) && gleich(H.beschaffenheitNoetig([lampe]), { vase: false, lampe: true }) && gleich(H.beschaffenheitNoetig([vase, lampe]), { vase: true, lampe: true }), 'welche Zustimmung nötig ist');

console.log(`\n${fail ? '❌' : '✅'} ${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
