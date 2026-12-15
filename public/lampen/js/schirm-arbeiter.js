// formsam — Lampenschirme: Web Worker des Schirm-Konfigurators (Modul-Worker, gestartet von seite.js)
// Rechnet das Dreiecksnetz abseits der Seite, damit Regler und Kacheln beim Neubau nicht stocken — das Geometrie-Modul ist dafür frei
// von DOM und three.js. Zwei Aufträge:
//   { nr, art: 'netz', cfg, qualitaet }  → { nr, ok: true, netz }           (Felder des Netzes werden übergeben, nicht kopiert)
//   { nr, art: 'stl',  cfg, name }       → { nr, ok: true, stl: ArrayBuffer, info }   (Druck-Qualität, binäres STL)
// Fehler: { nr, ok: false, fehler }. Nach dem Laden meldet er sich einmal mit { bereit: true, kann } (kann = baueSchirm ist da).
import * as G from './lampen-geometrie.js';

self.onmessage = (e) => {
  const { nr, art, cfg, qualitaet, name } = e.data || {};
  try {
    if (typeof G.baueSchirm !== 'function') throw new Error('baueSchirm fehlt');
    if (art === 'stl') {
      const netz = G.baueSchirm(cfg, { qualitaet: 'druck' });
      const bytes = G.stlBinaer(netz, name);
      // Nur den belegten Ausschnitt übergeben (falls stlBinaer ein Teilfeld eines größeren Puffers liefert)
      const puffer = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer;
      self.postMessage({ nr, ok: true, stl: puffer, info: netz.info }, [puffer]);
      return;
    }
    const netz = G.baueSchirm(cfg, { qualitaet: qualitaet || 'vorschau' });
    const felder = [netz.pos, netz.idx, netz.dicke, netz.teil].filter((f) => f && f.buffer instanceof ArrayBuffer).map((f) => f.buffer);
    self.postMessage({ nr, ok: true, netz }, [...new Set(felder)]);
  } catch (err) {
    self.postMessage({ nr, ok: false, fehler: String(err?.message || err) });
  }
};
self.postMessage({ bereit: true, kann: typeof G.baueSchirm === 'function' });
