#!/usr/bin/env node
// formsam — Lampenschirme: Farben der Ideen und Links, wenn der Shop eine Farbe nicht (mehr) führt (Prod hat andere Farben als der Test,
// und im Admin können Farben jederzeit wegfallen oder abgeschaltet werden).
//   node tools/test-lampen-farben.mjs
// Regel (public/lampen/js/seite.js, Kommentare „Lampen – Farben“):
//   · Eine Idee erscheint nur, wenn der Shop ihre Farbe führt — sonst zeigte ihr vorgerendertes Bild einen anderen Schirm als den, der
//     beim Klick lädt. Die Karte fällt weg, ihr Bild wird gar nicht abgerufen.
//   · Ein Link (?s=) mit einer Farbe, die der Shop nicht führt: Ist die Form genau eine Idee mit verfügbarer Farbe, deren Farbe, sonst die
//     erste Farbe des Shops — und die Seite sagt es („Die Farbe aus dem Link haben wir gerade nicht – …“).
// Den Ablauf im Browser prüft tmp-tests/lampen/live/prod/browser.mjs (Lauf „fremd“).
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let ok = 0, fail = 0;
const check = (b, name, info) => { if (b) { ok++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info !== undefined ? '  → ' + JSON.stringify(info).slice(0, 500) : '')); } };
const G = await import(pathToFileURL(path.join(ROOT, 'public/lampen/js/lampen-geometrie.js')).href);
const L = await import(pathToFileURL(path.join(ROOT, 'lib/lampen-seite.js')).href);
const js = readFileSync(path.join(ROOT, 'public/lampen/js/seite.js'), 'utf8');

console.log('— Ideen und die Farben des Produktivservers');
// Farben auf www.formsam.com, Stand Dezember 2026 (Admin → Farben; mokka, sand, staubblau, senf „auf Anfrage“). Fällt eine davon weg, blendet
// die Seite die betroffene Idee aus — dieser Test sagt dann, welche Idee eine neue Farbe (und neue Bilder) braucht.
const PROD = ['elfenbein', 'graphit', 'salbei', 'terrakotta', 'mokka', 'sand', 'staubblau', 'senf', 'lavendel', 'kirschrot', 'gold', 'kupfer'];
const fremd = G.INSPIRATIONEN.filter((i) => !PROD.includes(i.cfg.farbe)).map((i) => `${i.id}: ${i.cfg.farbe}`);
check(fremd.length === 0, 'jede der 12 Ideen hat eine Farbe, die es auf Prod gibt (sonst fiele ihre Karte dort weg)', fremd);
check(G.INSPIRATIONEN.find((i) => i.id === 'sternenhimmel')?.cfg.farbe === 'graphit', 'Sternenhimmel in Graphit (Tiefschwarz gibt es auf Prod nicht)');

console.log('— seite.js: Regel für fehlende Farben');
const bau = js.slice(js.indexOf('function baueIdeen('), js.indexOf('el.innerHTML = ideen.map'));
check(/\.filter\(\(i\) => i && typeof i\.id === 'string' && i\.cfg && farben\.some\(\(f\) => f\.id === i\.cfg\.farbe\)\)/.test(bau),
  'Ideen: nur mit einer Farbe, die der Shop führt (Filter vor dem Bau der Karten, also auch vor jedem Bildabruf)');
check(bau.indexOf('farben.some((f) => f.id === i.cfg.farbe)') < bau.indexOf('gueltig(i.cfg)'), 'Ideen: erst filtern, dann gueltig() — keine Karte mit ersetzter Farbe');
const start = js.slice(js.indexOf('async function start('));
check(start.indexOf('farben = (Array.isArray(daten.farben)') < start.indexOf('cfg = ausAdresse()') && start.indexOf('cfg = ausAdresse()') < start.indexOf('baueIdeen(daten)'),
  'start: Farben stehen fest, bevor Adresse und Ideen gelesen werden');
check(/cfg = ausAdresse\(\);\n  const farbeAusLink = linkFarbeErsetzen\(\);/.test(start), 'Link mit fremder Farbe: gleich nach dem Lesen der Adresse ersetzt und für die Meldung gemerkt');
check(/function linkFarbeErsetzen\(\) \{[\s\S]{0,300}farben\.some\(\(f\) => f\.id === roh\)\) return '';[\s\S]{0,300}formKode\(i\.cfg\) === k\);\s*if \(idee\) cfg = gueltig\(\{ \.\.\.cfg, farbe: idee\.cfg\.farbe \}\);\s*return roh;/.test(js),
  'Ersatz: Farbe der Idee gleicher Form, sonst die erste Farbe des Shops (gueltig)');
check(js.includes("if (farbeAusLink) melde(`Die Farbe aus dem Link haben wir gerade nicht – wir zeigen den Schirm in ${farbeVon(cfg.farbe).name}.`, { bleibt: true });"),
  'Meldung in Wir-Form mit Gedankenstrich „–“, bleibt stehen');

console.log('— Seite (Server): Farben und Bilder');
const daten = (h) => JSON.parse(h.match(/<script type="application\/json" id="ls-daten">([\s\S]*?)<\/script>/)[1]);
const farben = PROD.map((id) => ({ id, name: id, hex: '#808080', finish: 'matt', aufAnfrage: ['mokka', 'sand', 'staubblau', 'senf'].includes(id) }));
const d = daten(L.lampenSeite({ farben, stl: false }));
check(JSON.stringify(d.farben.map((f) => f.id)) === JSON.stringify(PROD) && d.farben.every((f) => !('aufAnfrage' in f)), '„auf Anfrage“-Farben stehen wie alle anderen zur Wahl (der Schirm ist ohnehin nur anfragbar)', d.farben);
check(G.INSPIRATIONEN.every((i) => d.bilder.includes(i.id) && d.bilderAn.includes(i.id)), 'zu jeder Idee liegen Bilder aus und an bereit', [d.bilder, d.bilderAn]);

console.log(`\n${ok} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
