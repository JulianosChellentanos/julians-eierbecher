// formsam — Maße der Produktseiten (/vasen/<slug>) im Hintergrund-Thread: größte Breite (Ø) und Öffnung (Ø) aus demselben 3D-Modell wie
// der Konfigurator (public/js/geometry.js buildModel → info.maxDiameter, info.openingDiameter; Anzeige dort: #dim-info, auf ganze mm
// gerundet). Ein Modell braucht 35–600 ms Rechenzeit — darum nie im Haupt-Thread des Servers (server.js vasenMasseHolen startet diesen
// Worker erst bei Bedarf und beendet ihn nach einer Minute ohne Arbeit). geometry.js lädt three über einen relativen Pfad, braucht in
// Node also keine Import-Map (wie tools/generate-stl.mjs).
// Nachricht rein: { code, config } → raus: { code, h, d, o } (mm, ganzzahlig wie im Konfigurator) | { code, error }
import { parentPort } from 'node:worker_threads';
import { buildModel } from '../public/js/geometry.js';

const mm = (v) => Number(Number(v).toFixed(0));   // wie app.js: info.maxDiameter.toFixed(0)

parentPort.on('message', (msg) => {
  const code = msg?.code;
  try {
    const { info, geometry } = buildModel({ ...(msg?.config || {}) });
    geometry?.dispose?.();
    const d = info.maxDiameter || info.topDiameter;
    if (!(info.height > 0) || !(d > 0)) throw new Error('keine Maße');
    parentPort.postMessage({ code, h: mm(info.height), d: mm(d), o: info.openingDiameter > 0 ? mm(info.openingDiameter) : null });
  } catch (err) {
    parentPort.postMessage({ code, error: String(err?.message || err).slice(0, 200) });
  }
});
