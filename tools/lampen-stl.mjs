// formsam — Lampenschirm als STL in Druckqualität schreiben (Vorschau-Modul /lampen, nur Testsystem).
// Aufruf: node tools/lampen-stl.mjs <kurzform | inspirations-id | alle> [zielordner]
//   kurzform          z. B. kuppel.220x140.plissee.a48.t4.d0.elfenbein (wie in der Adresse ?s=…)
//   inspirations-id   z. B. faltenkegel (siehe INSPIRATIONEN in public/lampen/js/lampen-geometrie.js)
//   alle              jede Inspiration
//   zielordner        Standard: tmp-tests/lampen/stl/
// Je Datei: Maße, Dreiecke, Gewicht, größter Überhang (Flächen und Kanten) und das Ergebnis der Druckprüfung (pruefeDruck misst nur am Netz).
// Exit 0 = alle geschrieben und druckbar, 1 = Prüfung nicht bestanden, 2 = Eingabe nicht verstanden.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INSPIRATIONEN, baueSchirm, dekodiere, kodiere, pruefeDruck, stlBinaer } from '../public/lampen/js/lampen-geometrie.js';

const wurzel = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [was, ziel = join(wurzel, 'tmp-tests/lampen/stl')] = process.argv.slice(2);
const zahl = (x, stellen = 1) => x.toFixed(stellen).replace('.', ',');

const auftraege = [];   // { datei, name, cfg }
if (was === 'alle') {
  for (const i of INSPIRATIONEN) auftraege.push({ datei: i.id, name: i.name, cfg: i.cfg });
} else if (was) {
  const idee = INSPIRATIONEN.find((i) => i.id === was), cfg = idee ? idee.cfg : dekodiere(was);
  if (cfg) auftraege.push({ datei: idee ? idee.id : kodiere(cfg), name: idee ? idee.name : kodiere(cfg), cfg });
}
if (!auftraege.length) {
  console.error('Aufruf: node tools/lampen-stl.mjs <kurzform | inspirations-id | alle> [zielordner]');
  console.error(`Inspirationen: ${INSPIRATIONEN.map((i) => i.id).join(', ')}`);
  console.error('Kurzform z. B.: kuppel.220x140.plissee.a48.t4.d0.elfenbein');
  process.exit(2);
}

mkdirSync(ziel, { recursive: true });
let schlecht = 0;
for (const a of auftraege) {
  const t0 = performance.now(), netz = baueSchirm(a.cfg, { qualitaet: 'druck' }), t1 = performance.now(), p = pruefeDruck(netz), t2 = performance.now();
  const pfad = join(ziel, `${a.datei}.stl`), daten = stlBinaer(netz, a.name), i = netz.info;
  writeFileSync(pfad, daten);
  console.log(`${pfad}`);
  console.log(`  ${kodiere(a.cfg)}`);
  console.log(`  Maße        Ø ${zahl(i.d)} × ${zahl(i.h)} mm, Lichtöffnung Ø ${zahl(i.oeffnungD)} mm, Wand ${zahl(i.wand)} mm`
    + `${i.tiefe ? `, Tiefe ${zahl(i.tiefeBegrenzt ?? i.tiefe, 2)} mm${i.tiefeBegrenzt !== null ? ` (gewünscht ${zahl(i.tiefe)})` : ''}` : ''}`
    + `, Fassung: ${i.speichen ? `${i.speichen} Speichen` : 'Vollscheibe'}`);
  console.log(`  Netz        ${i.dreiecke.toLocaleString('de-DE')} Dreiecke, ${zahl(daten.length / 1048576)} MB, gebaut in ${Math.round(t1 - t0)} ms, geprüft in ${Math.round(t2 - t1)} ms`);
  console.log(`  Gewicht     ≈ ${i.gewichtG} g (${zahl(i.volumenMm3 / 1000)} cm³)`);
  console.log(`  Überhang    Flächen höchstens ${zahl(p.ueberhangGrad, 2)}°, Kanten höchstens ${zahl(p.kantenGrad, 2)}°`
    + `${p.kanteBei && p.kantenGrad > p.ueberhangGrad ? ` (bei r ${zahl(p.kanteBei.r)}, z ${zahl(p.kanteBei.z)} mm)` : ''}`);
  console.log(`  Prüfung     ${p.ok ? 'bestanden' : 'NICHT bestanden'} — ${p.koerper} Körper, dicht: ${p.dicht ? 'ja' : 'nein'}, ein Teil: ${p.zusammenhaengend ? 'ja' : 'nein'}, `
    + `Bauraum: ${p.bauraumOk ? 'ja' : 'nein'}, dünnste Wand ${zahl(p.minWand, 2)} mm`);
  for (const f of p.fehler) console.log(`              ✗ ${f}`);
  for (const h of i.hinweise) console.log(`  Hinweis     ${h}`);
  if (!p.ok) schlecht++;
}
process.exit(schlecht ? 1 : 0);
