#!/usr/bin/env node
// formsam — Druck-Aufbau des Bildzeichens in der Story „Über formsam“ (public/css/studio.css, Keyframes sm-*; Regeln mit der Dauer:
// public/css/startseite-szenen.css .ss-b-druck).
//   node tools/check-story-druck.mjs         prüft, ob die Keyframes in studio.css zum Zeitplan unten und zu den Schichten im Logo passen (Exit 0/1)
//   node tools/check-story-druck.mjs --css   gibt die Keyframes neu aus (nach einer Änderung am Zeitplan oder am Bildzeichen in studio.css ersetzen)
// Ein kleiner Druckkopf fährt die fünf Schichten #fs-l5 (unten) … #fs-l1 (oben) ab, abwechselnd nach rechts und nach links; die Schicht
// erscheint per clip-path (inset relativ zum Begrenzungsrahmen der Schicht) genau hinter der Düse. Kopf und Masken teilen Zeitpunkte und
// Kurve. Die Schicht-Ränder liest das Skript aus den Pfaden in public/index.html (viewBox 0 0 78.99 100).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
const css = readFileSync(path.join(ROOT, 'public/css/studio.css'), 'utf8');
const szenen = readFileSync(path.join(ROOT, 'public/css/startseite-szenen.css'), 'utf8');   // Regeln .ss-b-druck (Dauer)

// Zeitplan (ms): Absenken, je Schicht Bahn + kurzes Verweilen + Leerfahrt zur nächsten, am Ende Abheben und Wegfahren
const INTRO = 220, DWELL = 50, MOVE = 85, EXIT = 400;
const SWEEP = { 5: 290, 4: 340, 3: 310, 2: 250, 1: 280 };
const EASE = 'cubic-bezier(.45,.05,.55,.95)';
const DIR = { 5: 1, 4: -1, 3: 1, 2: -1, 1: 1 }; // 1 = nach rechts, -1 = nach links (wie ein hin- und herfahrender Druckkopf)

const L = {};
for (const n of [5, 4, 3, 2, 1]) {
  const m = html.match(new RegExp(`id="fs-l${n}"[^>]*\\sd="([^"]+)"`));
  if (!m) { console.error(`#fs-l${n} nicht in public/index.html gefunden`); process.exit(1); }
  const z = m[1].replace(/[A-Za-z]/g, ' ').trim().split(/\s+/).map(Number);
  const xs = z.filter((_, i) => i % 2 === 0), ys = z.filter((_, i) => i % 2 === 1);
  L[n] = { x0: Math.min(...xs), x1: Math.max(...xs), y: Math.min(...ys), dir: DIR[n] };
}

let t = INTRO;
const plan = {};
for (const n of [5, 4, 3, 2, 1]) { plan[n] = { s: t, e: t + SWEEP[n], w: t + SWEEP[n] + DWELL }; t = plan[n].w + MOVE; }
const ende = plan[1].w + EXIT;
const D = Math.ceil(ende / 10) * 10;
const pct = (ms) => `${+(ms / D * 100).toFixed(2)}%`;
const start = (n) => (L[n].dir > 0 ? L[n].x0 : L[n].x1), stop = (n) => (L[n].dir > 0 ? L[n].x1 : L[n].x0);
const r = (v) => +v.toFixed(2);
const tr = (x, y) => `transform:translate(${r(x)}px,${r(y)}px)`;
const out = [];
// Kopf: senkt sich auf die unterste Schicht, fährt jede Schicht ab, verweilt kurz, wechselt diagonal zur nächsten; zuletzt hebt er ab und fährt weg
let k = [`0%{opacity:0;${tr(start(5), L[5].y - 9)};animation-timing-function:cubic-bezier(.22,1,.36,1)}`];
for (const n of [5, 4, 3, 2, 1]) {
  k.push(`${pct(plan[n].s)}{${n === 5 ? 'opacity:1;' : ''}${tr(start(n), L[n].y)};animation-timing-function:${EASE}}`);
  k.push(`${pct(plan[n].e)},${pct(plan[n].w)}{${tr(stop(n), L[n].y)};animation-timing-function:${EASE}}`);
}
k.push(`${pct(plan[1].w + 80)}{opacity:1}`, `${pct(ende)},100%{opacity:0;${tr(stop(1) + 16, -14)}}`);
out.push(`@keyframes sm-head{${k.join('')}}`);
// Glühen an der Düse: hell beim Extrudieren, gedimmt beim Verweilen und bei Leerfahrten
k = [`0%,${pct(plan[5].s - 40)}{opacity:.3}`];
for (const n of [5, 4, 3, 2, 1]) k.push(`${pct(plan[n].s)},${pct(plan[n].e)}{opacity:1}`, `${pct(plan[n].w)}{opacity:.3}`);
k.push('100%{opacity:.3}');
out.push(`@keyframes sm-glow{${k.join('')}}`);
// Frisch gelegte Bahn hinter der Düse: wächst mit dem Weg (gleiche Kurve; 16 Einheiten < schmalste Schicht, ragt also nie über den
// Schichtanfang hinaus), zeigt immer nach hinten (scaleX ±1) und kühlt beim Verweilen ab, bevor der Kopf weiterfährt
k = ['0%{opacity:0;transform:scaleX(0)}'];
for (const n of [5, 4, 3, 2, 1]) {
  k.push(`${pct(plan[n].s)}{opacity:1;transform:scaleX(0);animation-timing-function:${EASE}}`,
    `${pct(plan[n].e)}{opacity:1;transform:scaleX(${L[n].dir})}`, `${pct(plan[n].w)}{opacity:0;transform:scaleX(${L[n].dir})}`);
  if (n > 1) k.push(`${pct(plan[n].w + 1)}{opacity:0;transform:scaleX(0)}`);
}
k.push('100%{opacity:0;transform:scaleX(1)}');
out.push(`@keyframes sm-trail{${k.join('')}}`);
// Schichten: Maske fährt mit dem Kopf; opacity als Rückfall für Browser ohne clip-path auf SVG-Elementen (Schicht erscheint mit ihrer Bahn)
for (const n of [5, 4, 3, 2, 1]) {
  const zu = L[n].dir > 0 ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)';
  out.push(`@keyframes sm-l${n}{0%,${pct(plan[n].s - 1)}{opacity:0;clip-path:${zu}}${pct(plan[n].s)}{opacity:1;clip-path:${zu};animation-timing-function:${EASE}}${pct(plan[n].e)},100%{opacity:1;clip-path:inset(0 0 0 0)}}`);
}

if (process.argv.includes('--css')) {
  console.log(out.join('\n'));
  console.error(`Dauer ${D} ms (in startseite-szenen.css .ss-b-druck: animation … ${D / 1000}s), letzte Schicht fertig nach ${plan[1].e} ms`);
  process.exit(0);
}
const fehler = [];
for (const zeile of out) if (!css.includes(zeile)) fehler.push(`studio.css: ${zeile.slice(0, zeile.indexOf('{'))} weicht ab — mit --css neu erzeugen`);
const dauer = [...szenen.matchAll(/\.ss-b-druck\.ss-b-drucken[^{]*\{ animation: sm-[a-z0-9]+ ([\d.]+)s/g)].map((m) => +m[1]);
if (dauer.length !== 4 || dauer.some((d) => d * 1000 !== D)) fehler.push(`startseite-szenen.css: Animationsdauer ${dauer.join(', ')} s statt überall ${D / 1000} s`);
if (fehler.length) { console.error(fehler.join('\n')); process.exit(1); }
console.log(`ok – Druck-Aufbau: 5 Schichten, ${D} ms, Keyframes passen zu Zeitplan und Logo`);
