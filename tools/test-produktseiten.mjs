#!/usr/bin/env node
// formsam — Prüfung Produktseiten (lib/produktseiten.js, server.js Abschnitt „Produktseiten“, lib/vasen-masse-worker.js):
// /vasen, /vasen/<slug>, /sets/<slug> — Status-Codes (200/HEAD/304/405, 301 Slash/Schreibweise/ID/Titel/alter Slug, 410 versteckt, 404),
// Preis = Kasse (/api/quote) und Browser (pricing.js) samt Streichpreis mit sichtbarem 30-Tage-Satz und ohne Aktionsnamen, Farbe auf
// Anfrage ohne Warenkorb-Knopf und ohne Offer, JSON-LD (Product/Offer, BreadcrumbList, ProductCollection, CollectionPage), Hersteller und
// Hinweise, Canonical/og, Maße = buildModel, Maskierung (XSS aus galerie.json), Sitemap, data/vasen-adressen.json wächst nur, Startseite
// weiter ohne Product, Haupt-Thread beim Aufwärmen frei, Wartungsmodus 503. Eigene Shop-Instanz (DATA_DIR/ORDERS_DIR unter tmp-tests/).
//   node tools/test-produktseiten.mjs   → Exit 0/1
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'tmp-tests', `test-produktseiten-${process.pid}`);
const DATA = path.join(DIR, 'data'), ORDERS = path.join(DIR, 'orders');
const KEY = 'test-produkt-admin';
const BASE_OEFF = 'https://shop.example.test';
let pass = 0, fail = 0;
const check = (cond, label, extra) => {
  if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`, extra !== undefined ? JSON.stringify(extra).slice(0, 600) : ''); }
};
const lies = (f) => readFileSync(path.join(ROOT, f), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (t) => String(t).replace(/&nbsp;|\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const text = (html) => norm(String(html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
const jsonLd = (html) => [...String(html).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
/** Hauptteil der Seite (Bilder, Preis, Knöpfe, Merkmale) — ohne Kopf, „Weitere Entwürfe“ und Fuß */
const haupt = (html) => { const i = String(html).indexOf('<section class="raster produkt"'); return i < 0 ? '' : html.slice(i, html.indexOf('</section>', i)); };
const knoten = (ld, typ) => ld.flatMap((x) => x['@graph'] || [x]).filter((x) => x['@type'] === typ);

const P = await import('../public/js/pricing.js');
const Produkt = await import('../lib/produktseiten.js');
const { HINWEIS } = await import('../lib/produkthinweise.js');
const { buildModel } = await import('../public/js/geometry.js');

// ---------------------------------------------------------------------------
console.log('\n— Ohne Server: Adressen, Rahmen, Startseite, Weiche im Browser');
check(Produkt.slugAus('Twist Terrakotta') === 'twist-terrakotta' && Produkt.slugAus('Flow Matte White') === 'flow-matte-white' && Produkt.slugAus('Größe Übel Maß') === 'groesse-uebel-mass'
  && Produkt.slugAus('Café Crème') === 'cafe-creme' && Produkt.slugAus('  --  ') === '' && Produkt.slugAus('<script>alert(1)</script>') === 'script-alert-1-script',
'slugAus: klein, Umlaute (ae/oe/ue/ss), Akzente weg, sonst Bindestriche', [Produkt.slugAus('Größe Übel Maß'), Produkt.slugAus('Café Crème')]);
const lang = Produkt.slugAus('a'.repeat(58) + ' bc d');
check(lang.length <= 60 && !lang.endsWith('-') && Produkt.SLUG_RE.test(lang), 'slugAus: höchstens 60 Zeichen, kein Bindestrich am Ende', lang);
{
  const html = lies('public/index.html');
  const alle = [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*\bdata-ss-alle-designs\b/g)].map((m) => m[1]);
  check(alle.length === 3 && alle.every((h) => h === '/vasen') && /closest\?\.\('\[data-ss-alle-designs\]'\)/.test(lies('public/js/startseite.js')),
    'Startseite: die drei „Alle Designs“-Links zeigen auf /vasen (ohne JavaScript die Liste), js/startseite.js fängt sie weiter ab', alle);
  const s = lies('lib/seiten.js');
  check(/<a href="\/vasen"\$\{aktuell\('vasen'\)\}>Beliebte Designs<\/a>/.test(s) && !/href="\/entwuerfe">Beliebte Designs/.test(s), 'Kopf der eigenen Seiten: „Beliebte Designs“ → /vasen (aktuell auf den Produktseiten)');
  const g = lies('public/js/galerie.js');
  check(/if \(u\.searchParams\.get\('kaufen'\) === '1'\) \{\s*u\.searchParams\.delete\('kaufen'\);[^\n]*replaceState[^\n]*\n\s*inDenWarenkorb\(e\.id\);/.test(g),
    'galerie.js: /?entwurf=<id>&kaufen=1 legt den Entwurf wie der Dialog-Knopf in den Warenkorb (einmal, danach ohne ?kaufen)');
}

{
  // Set mit Foto (KI-Inszenierung wie auf der Startseite: Marke, Alternativtext, Hinweis „Pflanzen und Deko gehören nicht zum Set“)
  const h = Produkt.setSeite({ base: 'https://x.test', pfad: '/sets/trio', name: 'Trio', beschreibung: 'Drei Vasen.', jahr: 2026, mitSets: true,
    foto: { src: '/img/startseite/foto-set-trio-900.webp', srcset: '/img/startseite/foto-set-trio-600.webp 600w', w: 1216, h: 1216, alt: 'Drei Vasen (KI-Inszenierung)' },
    vasen: [{ titel: 'A', pfad: '/vasen/a', farbeName: 'Weiß', merkmale: 'Kugel', betrag: '20,00 €' }, { titel: 'B', pfad: '/vasen/b', farbeName: 'Weiß', merkmale: 'Kugel', betrag: '20,00 €' }],
    preis: { art: 'set', setpreis: '36,00 €', einzeln: '40,00 €', ersparnis: '4,00 €', zahl: 36 }, ust: 'inkl. MwSt.', versandText: 'zzgl. 4,90 € Versand · ab 39 € versandfrei', versandfrei: false,
    versandZahl: 4.9, lieferzeit: '5–8 Werktage', bestellbar: true, anfrage: false, hersteller: { name: 'formsam' }, hinweise: ['H'], liefergebietDE: true });
  const t = text(h);
  check(/alt="Drei Vasen \(KI-Inszenierung\)"/.test(h) && />KI-Inszenierung<\/span>/.test(h) && t.includes('Pflanzen und Deko gehören nicht zum Set') && t.includes('Setpreis · einzeln zusammen 40,00 € · Du sparst 4,00 €')
    && knoten(jsonLd(h), 'ProductCollection')[0]?.offers?.price === '36.00' && h.includes('<meta property="og:image" content="https://x.test/img/startseite/foto-set-trio-900.webp">'),
  'Set mit Foto: KI-Marke, Hinweis, Setpreis mit Ersparnis wie die Startseite, Offer = Setpreis, og:image = Foto');
  check(h.includes('<div class="p-bilder"><figure class="p-bild">') && !/class="p-bilder"[^>]*tabindex/.test(h) && /\.p-bilder:focus-visible\{outline:2px solid var\(--tinte\);outline-offset:4px\}/.test(Produkt.PRODUKT_CSS),
    'Bilderleiste mit nur einem Bild ohne Tabstopp; mit mehreren fokussierbar mit sichtbarem Fokusring');
  check(/@media \(min-width:1024px\) and \(min-height:\d+px\)\{\.produkt>\.p-text\{position:sticky;top:\d+px\}\.produkt>\.p-text:has\(details\[open\]\)\{position:static\}\}/.test(Produkt.PRODUKT_CSS),
    'Desktop: Infospalte (Preis, Knöpfe) bleibt neben den großen Bildern stehen (sticky unter dem Kopf, nur in Fenstern, in die sie ganz passt, nicht mit aufgeklappter Preisaufstellung)');
  const sd = lies('public/js/ss-designs.js');
  check(/let setAusAdresse = \(\(\) => \{ try \{ return new URL\(location\.href\)\.searchParams\.get\('set'\); \}/.test(sd) && /if \(sets\.some\(\(s\) => s\.id === setAusAdresse\)\) setOffen = setAusAdresse;/.test(sd)
    && /u\.searchParams\.delete\('set'\); history\.replaceState/.test(sd), 'Startseite: /?set=<id>#sets (Set-Seite „Set im Shop ansehen“) klappt genau dieses Set auf, danach ohne ?set');
  check(/zustand === 'anfrage' \? 'Preis auf Anfrage' : setZeilenPreisHTML\(preis\)/.test(sd) && /const zustand = setZustand\(set\), preis = zustand \? null : setPreis\(set\)/.test(sd),
    'Startseite: Set mit Farbe auf Anfrage bzw. gesperrtem Entwurf ohne Summe („Preis auf Anfrage“) — wie /vasen und /sets/<slug>');
}

// ---------------------------------------------------------------------------
// Instanz
// ---------------------------------------------------------------------------
const freierPort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
const PORT = await freierPort();
const BASE = `http://127.0.0.1:${PORT}`;
async function req(method, pfad, body, headers = {}) {
  const h = { ...headers };
  let data;
  if (body !== undefined && body !== null) { data = typeof body === 'string' ? body : JSON.stringify(body); h['content-type'] ||= 'application/json'; }
  const r = await fetch(BASE + pfad, { method, headers: h, body: data, redirect: 'manual' });
  const t = await r.text();
  let json = null; try { json = JSON.parse(t); } catch { /* kein JSON */ }
  return { status: r.status, headers: Object.fromEntries(r.headers), json, text: t };
}
const admin = (method, pfad, body, headers = {}) => req(method, pfad, body, { 'x-admin-key': KEY, ...headers });
mkdirSync(DATA, { recursive: true }); mkdirSync(ORDERS, { recursive: true });
const FIRMA = { name: 'formsam', owner: 'Paula Probe', street: 'Probeweg 7', zip: '54321', city: 'Probstadt', country: 'Deutschland', email: 'firma@formsam.example',
  phone: '+49 30 1234567', kleinunternehmer: true, iban: 'DE89 3704 0044 0532 0130 00' };
writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({
  adminKey: KEY, wartung: { aktiv: false }, company: FIRMA, shop: { lieferzeit: '5–8 Werktage', liefergebiet: 'Deutschland' },
  legal: { hoster: 'Probe-Hosting GmbH, Serverweg 1, 10115 Berlin', serverOrt: 'Berlin (Deutschland)', avVertrag: true, mailVersand: 'eigen' },
  mail: { enabled: false, publicUrl: BASE_OEFF },
}, null, 2));
let srv = null, log = '';
const ende = (code) => { try { srv?.kill(); } catch { /* schon weg */ } try { rmSync(DIR, { recursive: true, force: true }); } catch { /* egal */ } process.exit(code); };
process.on('uncaughtException', (e) => { console.error('Abbruch:', e); console.error(log.slice(-3000)); ende(1); });
async function stoppen() { if (!srv) return; const weg = new Promise((r) => srv.once('exit', r)); srv.kill(); await weg; srv = null; }
/** Server starten; zeiten = Antwortzeiten von /api/pricing in den ersten Sekunden (Aufwärmen der Maße im Hintergrund-Thread) */
async function starten({ messen = false } = {}) {
  await stoppen();
  log = '';
  srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: DATA, ORDERS_DIR: ORDERS, TRUST_PROXY: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
  let bereit = false;
  for (let i = 0; i < 150 && !bereit; i++) { try { bereit = (await fetch(`${BASE}/api/pricing`)).ok; } catch { await sleep(100); } }
  if (!bereit) { console.error('Server startet nicht:\n' + log); ende(1); }
  const zeiten = [];
  if (messen) {
    const bis = Date.now() + 4500;
    while (Date.now() < bis) { const t0 = performance.now(); await fetch(`${BASE}/api/pricing`); zeiten.push(performance.now() - t0); await sleep(40); }
  }
  return zeiten;
}
const ADR_DATEI = path.join(DATA, 'vasen-adressen.json');
const adressen = () => (existsSync(ADR_DATEI) ? JSON.parse(readFileSync(ADR_DATEI, 'utf8')) : null);

try {
  await starten();
  // Startbestand der Galerie (9 formsam-Entwürfe) ist angelegt; die Adressen hält der Server kurz nach dem Start fest
  for (let i = 0; i < 60 && !adressen(); i++) await sleep(100);
  const adr0 = adressen();
  check(adr0 && Object.keys(adr0.vasen).length >= 6 && Object.keys(adr0.sets).length >= 1 && adr0.vasen['twist-terrakotta'], 'data/vasen-adressen.json beim Start angelegt (Vasen und Sets)', adr0);
  const galerie0 = JSON.parse(readFileSync(path.join(DATA, 'galerie.json'), 'utf8'));
  const nach = (titel) => galerie0.find((e) => e.titel === titel);
  const [twist, orbit, flow, drop, voronoi] = ['Twist', 'Orbit', 'Flow', 'Drop', 'Voronoi'].map(nach);
  await stoppen();

  // Umbau der Daten: Orbit umbenannt (alter Slug → 301), Voronoi versteckt (→ 410), Flow mit gefährlichem Titel (Maskierung),
  // Staubblau (Drop) nur auf Anfrage, laufende Aktion auf Rippen (Twist) mit 30-Tage-Historie davor
  const galerie1 = galerie0.map((e) => (e.id === orbit.id ? { ...e, titel: 'Orbit Neu' } : e.id === voronoi.id ? { ...e, status: 'versteckt' }
    : e.id === flow.id ? { ...e, titel: 'Flow "<script>alert(1)</script>', beschreibung: '</script><img src=x onerror=alert(2)> & „Kurve“' } : e));
  writeFileSync(path.join(DATA, 'galerie.json'), JSON.stringify(galerie1, null, 2));
  const st = JSON.parse(readFileSync(path.join(DATA, 'settings.json'), 'utf8'));
  st.colors = st.colors.map((c) => (c.id === 'staubblau' ? { ...c, aufAnfrage: true } : c));
  const tage = (n) => new Date(Date.now() + n * 864e5).toISOString();
  st.aktionen = [{ id: 'rippen20', name: 'Geheimaktion Neukunden', prozent: 20, start: tage(-2), ende: tage(3), produkte: 'vase', muster: ['rippen'], mengenrabatt: false, hinweis: 'Nur solange der Vorrat reicht', aktiv: true }];
  writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify(st, null, 2));
  const histDatei = path.join(DATA, 'preis-historie.json'), hist = JSON.parse(readFileSync(histDatei, 'utf8'));
  hist.eintraege.unshift({ ...structuredClone(hist.eintraege[0]), at: tage(-100), aktionen: [] });
  writeFileSync(histDatei, JSON.stringify(hist));
  const zeiten = await starten({ messen: true });
  zeiten.sort((a, b) => a - b);
  check(zeiten.length > 20 && zeiten[zeiten.length - 1] < 400, `Haupt-Thread beim Aufwärmen frei: ${zeiten.length} Abrufe von /api/pricing in den ersten Sekunden, längster ${Math.round(zeiten.at(-1))} ms (Maße im Hintergrund-Thread)`, zeiten.slice(-5));

  // Browser-Sicht: Preise wie die Seite im Shop (pricing.js mit /api/pricing und /api/colors), Einträge wie /api/galerie
  P.setPricing((await req('GET', '/api/pricing')).json); P.setColors((await req('GET', '/api/colors')).json);
  const sichtbar = ((await req('GET', '/api/galerie?anzahl=24')).json?.eintraege || []).filter((e) => e.kuratiert);
  const farbName = (c) => (c ? (c.finish && c.finish !== 'matt' ? `${c.name} (${c.finish === 'metall' ? 'metallic' : 'glänzend'})` : c.name) : '');
  const posten = (e) => ({ product: e.config.product || 'vase', config: e.config, color: e.config.color || null, colorName: farbName(P.colorByRef(e.config.color, null)), qty: 1, saucer: false });
  check(sichtbar.length === 8 && !sichtbar.some((e) => e.id === voronoi.id), 'Ausgangslage: 8 sichtbare formsam-Entwürfe (Voronoi versteckt)', sichtbar.length);

  console.log('\n— /vasen (Liste)');
  let r = await req('GET', '/vasen', null, { 'accept-encoding': 'gzip' });
  const liste = r.text;
  check(r.status === 200 && /^text\/html/.test(r.headers['content-type']) && r.headers['cache-control'] === 'no-cache' && /^"p-/.test(r.headers.etag || '') && r.headers['x-content-type-options'] === 'nosniff',
    'GET /vasen: 200 HTML, no-cache, ETag, Schutz-Kopfzeilen', r.headers);
  check((await req('GET', '/vasen', null, { 'if-none-match': r.headers.etag })).status === 304, '/vasen: 304 bei gleichem ETag');
  const kopf = await fetch(BASE + '/vasen', { method: 'HEAD' });
  check(kopf.status === 200 && (await kopf.text()) === '' && /^text\/html/.test(kopf.headers.get('content-type')), 'HEAD /vasen: 200 ohne Inhalt');
  r = await req('POST', '/vasen', {});
  check(r.status === 405 && /GET, HEAD/.test(r.headers.allow || ''), 'POST /vasen → 405 mit Allow', r.status);
  const listenLinks = [...liste.matchAll(/<h2><a href="(\/vasen\/[a-z0-9-]+)">/g)].map((m) => m[1]);
  check(listenLinks.length === 8 && /<title>Vasen aus dem 3D-Drucker – fertige Entwürfe · formsam<\/title>/.test(liste) && liste.includes(`<link rel="canonical" href="${BASE_OEFF}/vasen">`)
    && /<h1>Vasen<\/h1>/.test(liste) && liste.includes('href="/sets/'), '/vasen: Titel, Canonical, H1, alle 8 Entwürfe verlinkt, Sets verlinkt', listenLinks);
  const ldListe = jsonLd(liste);
  const sammlung = knoten(ldListe, 'CollectionPage')[0];
  check(sammlung?.mainEntity?.['@type'] === 'ItemList' && sammlung.mainEntity.itemListElement.length >= 9 && sammlung.mainEntity.itemListElement.every((x, i) => x.position === i + 1 && x.url.startsWith(BASE_OEFF + '/'))
    && knoten(ldListe, 'BreadcrumbList')[0]?.itemListElement.length === 2, '/vasen: CollectionPage mit ItemList (Vasen und Sets), Brotkrumen', sammlung?.mainEntity?.itemListElement?.length);
  check(/aria-current="page">Beliebte Designs/.test(liste) && !/Geheimaktion|Neukunden|Vorrat/.test(liste), '/vasen: „Beliebte Designs“ aktuell, kein Aktionsname, keine Knappheit');

  console.log('\n— Weiterleitungen, 410, 404');
  const slugVon = async (id) => { const x = await req('GET', `/vasen/${id}`); return x.status === 301 ? x.headers.location.replace('/vasen/', '') : null; };
  const twistSlug = await slugVon(twist.id), orbitSlug = await slugVon(orbit.id), flowSlug = await slugVon(flow.id), dropSlug = await slugVon(drop.id);
  check(twistSlug === 'twist-terrakotta' && orbitSlug === 'orbit-neu-salbei' && /^flow-script-alert-1-script-/.test(flowSlug || '') && dropSlug === 'drop-staubblau',
    '/vasen/<Galerie-ID> → 301 auf die Adresse aus Titel und Farbe', [twistSlug, orbitSlug, flowSlug, dropSlug]);
  check((await req('GET', `/vasen/${twist.id.toLowerCase()}`)).headers.location === '/vasen/twist-terrakotta', 'ID in Kleinbuchstaben → 301');
  for (const [von, nachZiel, was] of [['/vasen/', '/vasen', 'Slash'], ['/vasen/twist-terrakotta/', '/vasen/twist-terrakotta', 'Slash'], ['/vasen/Twist-Terrakotta', '/vasen/twist-terrakotta', 'Schreibweise'],
    ['/vasen/twist', '/vasen/twist-terrakotta', 'nur Titel'], ['/vasen/orbit-salbei', '/vasen/orbit-neu-salbei', 'alter Slug nach Umbenennung'], ['/sets', '/vasen#sets', 'Sets ohne Namen'],
    ['/vasen/twist-terrakotta?ref=ABCD', null, 'Abfrage bleibt']]) {
    r = await req('GET', von);
    if (nachZiel === null) check(r.status === 200, `${von} → 200 (${was})`, r.status);
    else check(r.status === 301 && r.headers.location === nachZiel && r.headers['cache-control'] === 'no-cache', `${von} → 301 ${nachZiel} (${was})`, [r.status, r.headers.location]);
  }
  r = await req('GET', '/vasen/twist/?x=1');
  check(r.status === 301 && r.headers.location === '/vasen/twist?x=1', 'Weiterleitung behält die Abfrage (?x=1)', r.headers.location);
  r = await req('GET', '/vasen/voronoi-elfenbein');
  check(r.status === 410 && /noindex/.test(r.headers['x-robots-tag'] || '') && r.text.includes('<meta name="robots" content="noindex, follow">') && /Diesen Entwurf gibt es nicht mehr/.test(r.text) && r.text.includes('href="/vasen"'),
    'versteckter Entwurf (bekannte Adresse) → 410 mit noindex und Weg zur Liste', [r.status, r.headers['x-robots-tag']]);
  check((await req('GET', `/vasen/${voronoi.id}`)).status === 410, 'versteckter Entwurf über seine ID → 410');
  for (const p of ['/vasen/gibt-es-nicht', '/vasen/twist-terrakotta/x', '/sets/gibt-es-nicht', '/vasenx']) {
    r = await req('GET', p, null, { accept: 'text/html' });
    check(r.status === 404, `${p} → 404`, r.status);
  }
  const adr1 = adressen();
  check(adr1.vasen['orbit-salbei'] === orbit.id && adr1.vasen['orbit-neu-salbei'] === orbit.id && adr1.vasen['voronoi-elfenbein'] === voronoi.id
    && Object.keys(adr0.vasen).every((k) => adr1.vasen[k] === adr0.vasen[k]), 'data/vasen-adressen.json wächst nur (alter und neuer Orbit-Slug, versteckter Voronoi bleiben)', adr1.vasen);

  console.log('\n— /vasen/<slug>: Preis wie Kasse und Browser, Pflichtangaben, JSON-LD');
  const twistE = sichtbar.find((e) => e.id === twist.id);
  const twistCfg = twistE.config;
  const mo = buildModel({ ...twistCfg }).info;
  for (const e of sichtbar) {
    const slug = await slugVon(e.id);
    r = await req('GET', `/vasen/${slug}`);
    const html = r.text, t = text(html), ld = jsonLd(html), prod = knoten(ld, 'Product')[0];
    const it = posten(e);
    const anfrage = !!P.itemAnfrageFarbe(it);
    const q = await req('POST', '/api/quote', { items: [it] });
    const unit = P.unitPrice(it), ref = P.referenzpreis(it), preisText = P.fmt(unit).replace(/\u00a0/g, ' ');
    const brot = knoten(ld, 'BreadcrumbList')[0]?.itemListElement || [];
    const gemeinsam = r.status === 200 && html.includes(`<link rel="canonical" href="${BASE_OEFF}/vasen/${slug}">`) && html.includes('<meta property="og:type" content="product">')
      && new RegExp(`<meta property="og:image" content="${BASE_OEFF}/img/`).test(html) && /<h1 id="p-titel">/.test(html) && /<meta name="description" content="[^"]{60,}">/.test(html)
      && t.includes('Hersteller formsam Paula Probe Probeweg 7 54321 Probstadt E-Mail: firma@formsam.example') && t.includes(norm(HINWEIS.material)) && /Höhe \d+ cm \(\d+ mm\)/.test(t)
      && brot.length === 3 && brot[2].item === `${BASE_OEFF}/vasen/${slug}` && prod?.sku === e.code && prod.brand?.name === 'formsam' && prod.manufacturer?.['@id'] === `${BASE_OEFF}/#organisation`
      && knoten(ld, 'OnlineStore')[0]?.['@id'] === `${BASE_OEFF}/#organisation` && !prod.aggregateRating && !prod.review && !JSON.stringify(ld).includes('hasMerchantReturnPolicy')
      && !/Geheimaktion|Neukunden|Vorrat/.test(html) && !/\/api\/design\/[^"]*\/thumb/.test(html) && /aria-current="page">Beliebte Designs/.test(html) && t.includes(`© ${new Date().getFullYear()} formsam`);
    if (anfrage) {
      check(gemeinsam && !prod.offers && !/In den Warenkorb/.test(t) && /Farbe anfragen/.test(t) && html.includes('href="/#angebot"') && /gibt es gerade nur auf Anfrage/.test(t) && html.includes(`href="/?d=${e.code}#gestalten"`),
        `${slug}: Farbe auf Anfrage → kein Warenkorb-Knopf, kein Offer, „Farbe anfragen“, anpassen geht`, { status: r.status, offers: prod?.offers, t: t.slice(0, 300) });
      continue;
    }
    const offer = prod?.offers;
    const kasse = q.status === 200 && Math.abs(q.json.lines[0].unit - unit) < 0.005 && Math.abs(q.json.shipping - offer?.shippingDetails?.shippingRate?.value) < 0.005;
    const seite = t.includes(preisText) && offer?.price === unit.toFixed(2) && /^\d+\.\d{2}$/.test(offer.price) && offer.priceCurrency === 'EUR' && offer.availability === 'https://schema.org/MadeToOrder'
      && offer.shippingDetails?.shippingDestination?.addressCountry === 'DE' && t.includes('Endpreis, keine USt. nach § 19 UStG') && t.includes(P.versandText().replace(/\u00a0/g, ' '))
      && html.includes('<a href="/versand">') && t.includes('Lieferzeit: 5–8 Werktage') && html.includes(`href="/?entwurf=${e.id}&amp;kaufen=1">In den Warenkorb</a>`) && html.includes(`href="/?d=${e.code}#gestalten">Im Konfigurator anpassen</a>`);
    const h = haupt(html), ht = text(h);
    const streich = ref
      ? h.includes(`<s aria-hidden="true">${P.fmt(ref.tiefst)}</s>`) && ht.includes(P.referenzText(ref.tiefst).replace(/\u00a0/g, ' ')) && /Aktionspreis bis \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr/.test(ht) && /^\d{4}-\d\d-\d\d$/.test(offer.priceValidUntil || '')
        && !/So setzt sich der Preis zusammen/.test(ht)
      : !/<s\b/.test(h) && !/Niedrigster Preis/.test(ht) && !offer.priceValidUntil && /So setzt sich der Preis zusammen/.test(ht);
    check(gemeinsam && kasse && seite && streich, `${slug}: ${preisText}${ref ? ` statt ${P.fmt(ref.tiefst).replace(/\u00a0/g, ' ')} mit 30-Tage-Satz` : ''} = Kasse (/api/quote) und Browser, Offer, Versand, Lieferzeit, Hersteller, Hinweise, Knöpfe`,
      { status: r.status, gemeinsam, kasse, seite, streich, unit, ref, offer, quote: q.json?.lines?.[0]?.unit });
  }
  r = await req('GET', '/vasen/twist-terrakotta');
  const tw = text(r.text), twProd = knoten(jsonLd(r.text), 'Product')[0];
  const mm = (v) => Number(Number(v).toFixed(0));
  check(tw.includes(`Größte Breite Ø ${String(mm(mo.maxDiameter) / 10).replace('.', ',')} cm (${mm(mo.maxDiameter)} mm)`) && tw.includes(`Öffnung Ø ${String(mm(mo.openingDiameter) / 10).replace('.', ',')} cm (${mm(mo.openingDiameter)} mm)`)
    && twProd.width?.value === mm(mo.maxDiameter) && twProd.height?.value === twistCfg.height && twProd.height.unitCode === 'MMT',
  `Maße = buildModel wie im Konfigurator (Twist: ${twistCfg.height} mm hoch, Ø ${mm(mo.maxDiameter)} mm, Öffnung Ø ${mm(mo.openingDiameter)} mm)`, tw.match(/Höhe.*Design-Code/)?.[0]);
  check(P.referenzpreis(posten(twistE)) !== null && /Niedrigster Preis der letzten 30 Tage/.test(tw), 'Aktion auf Rippen: Twist zeigt Streichpreis mit sichtbarem 30-Tage-Satz (abgedeckt)');
  const twH = haupt(r.text);
  check(twH.indexOf('design-twist') > -1 && twH.indexOf('design-twist') < twH.indexOf('fdm-card-twist') && /alt="Twist in Terrakotta, inszeniert \(KI-Inszenierung\)"/.test(r.text)
    && />KI-Inszenierung<\/span>/.test(r.text) && /KI-Inszenierung: Oberfläche und Details können abweichen/.test(tw), 'Bilder: Render zuerst, KI-Bild danach mit Marke, Alternativtext und Hinweis');
  check(tw.includes('Teil des Sets') && /href="\/sets\/[a-z0-9-]+"/.test(r.text) && /Weitere Entwürfe/.test(tw), 'Twist: Set-Link und „Weitere Entwürfe“');

  console.log('\n— Maskierung (Titel und Beschreibung aus galerie.json)');
  r = await req('GET', `/vasen/${flowSlug}`);
  const flowLd = r.text.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1] || '';
  check(r.status === 200 && !/<script>alert|<img src=x|onerror=alert\(2\)>/.test(r.text) && r.text.includes('&lt;script&gt;alert(1)&lt;/script&gt;') && r.text.includes('&lt;img src=x onerror=alert(2)&gt;')
    && !/<\/script/i.test(flowLd) && !flowLd.includes('<') && knoten(JSON.parse(flowLd)['@graph'] ? [JSON.parse(flowLd)] : [], 'Product')[0]?.name.includes('<script>alert(1)</script>'),
  'Titel/Beschreibung mit <script>, <img onerror> und Anführungszeichen: im HTML maskiert, im JSON-LD als \\u003c (parsebar, Text unverändert)', r.text.match(/<h1[^>]*>.*?<\/h1>/)?.[0]);
  check((await req('GET', '/vasen')).text.includes('Flow &quot;&lt;script&gt;'), '/vasen: Titel maskiert');

  console.log('\n— /sets/<slug>');
  const setLinks = [...new Set([...liste.matchAll(/href="(\/sets\/[a-z0-9-]+)"/g)].map((m) => m[1]))];
  const start = (await req('GET', '/api/startseite')).json;
  check(setLinks.length === start.sets.length && setLinks.length >= 1, `Sets aus /api/startseite verlinkt (${setLinks.join(', ')})`, setLinks);
  for (const [i, s] of start.sets.entries()) {
    r = await req('GET', setLinks[i]);
    const t = text(r.text), ld = jsonLd(r.text), col = knoten(ld, 'ProductCollection')[0];
    const items = s.eintraege.map(posten);
    const anfrage = items.some((it) => P.itemAnfrageFarbe(it));
    const q = anfrage ? null : await req('POST', '/api/quote', { items });
    const summe = q ? Math.round((q.json.subtotal - (q.json.setRabatt || 0)) * 100) / 100 : 0;
    // Farbe auf Anfrage im Set: kein Preis, kein Offer (wie die Vase); sonst Setpreis = Kasse mit Steuer- und Versandhinweis
    const preisOk = anfrage ? !col?.offers && /nur auf Anfrage/.test(t) && !t.includes('Endpreis')
      : t.includes(P.fmt(summe).replace(/\u00a0/g, ' ')) && col?.offers?.price === summe.toFixed(2) && t.includes('Endpreis, keine USt. nach § 19 UStG') && t.includes('Lieferzeit:');
    check(r.status === 200 && r.text.includes(`<link rel="canonical" href="${BASE_OEFF}${setLinks[i]}">`) && col?.includesObject?.length === s.eintraege.length
      && col.includesObject.every((x) => /\/vasen\/[a-z0-9-]+#produkt$/.test(x.typeOfGood['@id'])) && preisOk && t.includes('Hersteller') && t.includes(norm(HINWEIS.wasser)) && /sagen wir aber nicht zu/.test(HINWEIS.wasser)
      && s.eintraege.every((e) => t.includes(e.titel)) && !/Geheimaktion|Neukunden|Vorrat/.test(r.text),
    `${setLinks[i]}: ProductCollection, Vasen verlinkt, ${anfrage ? 'Farbe auf Anfrage → ohne Preis und Offer' : `Preis = Kasse (${P.fmt(summe).replace(/\u00a0/g, ' ')})`}, Hersteller, Hinweise`,
    { status: r.status, preisOk, summe, offers: col?.offers, t: t.slice(0, 400) });
  }
  check((await req('GET', `${setLinks[0]}/`)).headers.location === setLinks[0] && (await req('GET', setLinks[0].toUpperCase().replace('/SETS/', '/sets/'))).headers.location === setLinks[0], 'Set: Slash und Schreibweise → 301');

  console.log('\n— Sitemap, Startseite, FAQ-Kopf');
  const locs = [...(await req('GET', '/sitemap.xml')).text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(BASE_OEFF, ''));
  const erwartet = ['/vasen', ...listenLinks, ...setLinks];
  check(erwartet.every((x) => locs.includes(x)) && !locs.includes('/vasen/voronoi-elfenbein') && !locs.includes('/vasen/orbit-salbei') && locs.indexOf('/vasen') < locs.indexOf('/faq'),
    'Sitemap: /vasen, alle Vasen- und Set-Seiten, ohne versteckte und alte Adressen', locs);
  const llms = (await req('GET', '/llms.txt')).text;
  check(erwartet.every((x) => llms.includes(`(${BASE_OEFF}${x})`)) && !llms.includes('/vasen/voronoi-elfenbein') && !llms.includes('/vasen/orbit-salbei')
    && /^- \[Vase Twist in Terrakotta\]\(/m.test(llms) && /^- \[Set „[^“]+“ \(\d Vasen\)\]\(/m.test(llms) && !/Geheimaktion|Neukunden|Vorrat/.test(llms),
  '/llms.txt: /vasen, alle Vasen- und Set-Seiten mit Namen (ohne versteckte und alte Adressen, ohne Aktionsnamen)', llms);
  r = await req('GET', '/');
  check(!jsonLd(r.text).some((x) => JSON.stringify(x).includes('"Product"') || JSON.stringify(x).includes('"Offer"')), 'Startseite weiter ohne Product/Offer');
  r = await req('GET', '/faq');
  check(r.text.includes('<a href="/vasen">Beliebte Designs</a>'), '/faq: Kopf „Beliebte Designs“ → /vasen (nicht aktuell)');

  console.log('\n— Weiterleitung mit Abfrage, Bilderleiste, Set-Link (Audit-Prüfung 12/2026)');
  for (const [von, nachZiel] of [['/sets?utm_source=x', '/vasen?utm_source=x#sets'], ['/sets/?a=1', '/vasen?a=1#sets']]) {
    r = await req('GET', von);
    check(r.status === 301 && r.headers.location === nachZiel, `${von} → 301 ${nachZiel} (Abfrage vor dem Anker, sonst ginge sie im Fragment verloren)`, r.headers.location);
  }
  r = await req('GET', '/vasen/twist-terrakotta');
  check(/^<section class="raster produkt"[^>]*>\n<div class="p-bilder" tabindex="0" role="region" aria-label="Bilder">/.test(haupt(r.text)),
    'Produktseite mit zwei Bildern: Bilderleiste per Tastatur erreichbar (tabindex="0", role="region", Name „Bilder“ — am Handy ein waagrechter Streifen)', haupt(r.text).slice(0, 160));

  console.log('\n— Ersetzt, Farbe aus dem Shop, Set mit Farbe auf Anfrage, Set während einer Aktion');
  // Startbestand-Set „Trio“ (ID trio) durch ein gleichnamiges mit neuer ID ersetzt (wie „Startbestand als Vorlage“ im Admin); ein neuer
  // Voronoi in derselben Farbe, während der alte versteckt bleibt; eine Kopie des sichtbaren Twist (gleicher Titel und Farbe); die Farbe von
  // Orbit aus dem Shop genommen; ein Set mit Drop (Staubblau nur auf Anfrage); ein Set mit Twist (Aktion auf Rippen)
  const startSets = (await req('GET', '/api/startseite')).json.sets;
  const trioAlt = startSets.find((s) => s.id === 'trio');
  const orbitFarbe = sichtbar.find((e) => e.id === orbit.id).config.color;
  const andere = sichtbar.find((e) => ![twist.id, drop.id, orbit.id, flow.id].includes(e.id) && !P.itemAnfrageFarbe(posten(e)) && e.config.color !== orbitFarbe);
  await stoppen();
  const galerie2 = JSON.parse(readFileSync(path.join(DATA, 'galerie.json'), 'utf8'));
  const jetzt = new Date().toISOString();
  galerie2.push({ ...galerie0.find((e) => e.id === voronoi.id), id: 'VRNEU234', createdAt: jetzt, freigegebenAt: jetzt },
    { ...galerie0.find((e) => e.id === twist.id), id: 'TWNEU234', createdAt: jetzt, freigegebenAt: jetzt });
  writeFileSync(path.join(DATA, 'galerie.json'), JSON.stringify(galerie2, null, 2));
  const st2 = JSON.parse(readFileSync(path.join(DATA, 'settings.json'), 'utf8'));
  st2.colors = st2.colors.map((c) => (c.id === orbitFarbe ? { ...c, active: false } : c));
  const setVon = (id, name, eintraege) => ({ id, name, beschreibung: '', label: '', eintraege, aktiv: true, preis: { art: 'summe' } });
  st2.startseite = { ...(st2.startseite || {}), sets: [setVon('trio0001', 'Trio', trioAlt.eintraege.map((e) => e.id)), setVon('anfr0001', 'Mit Anfrage', [drop.id, andere.id]),
    setVon('ripp0001', 'Rippen-Paar', [twist.id, andere.id])] };
  writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify(st2, null, 2));
  await starten();
  // R1: Set ersetzt → die bekannte Adresse zeigt das neue Set (kein dauerhaftes 410 mit noindex); die Datei ordnet den Slug neu zu
  r = await req('GET', '/sets/trio');
  await req('GET', '/vasen');   // vergibt die Adressen der Vasen; die Datei schreibt der Server danach (speicherKette) — kurz darauf warten
  let adr2 = adressen();
  for (let i = 0; i < 50 && !(adr2?.sets?.trio === 'trio0001' && adr2.vasen['voronoi-elfenbein'] === 'VRNEU234' && adr2.vasen['twist-terrakotta-twneu234']); i++) { await sleep(100); adr2 = adressen(); }
  const locs2 = (await req('GET', '/sitemap.xml')).text;
  check(r.status === 200 && /<h1 id="p-titel">Set „Trio“<\/h1>/.test(r.text) && !/noindex/.test(r.headers['x-robots-tag'] || '') && adr2.sets.trio === 'trio0001'
    && locs2.includes(`${BASE_OEFF}/sets/trio<`) && !locs2.includes('/sets/trio-trio0001'), 'Set durch ein gleichnamiges mit neuer ID ersetzt: /sets/trio → 200 mit dem neuen Set, Slug in der Datei neu zugeordnet, Sitemap ohne „trio-<id>“',
  { status: r.status, sets: adr2.sets });
  check((await req('GET', '/sets/duo')).status === 410, 'Set ohne Nachfolger (Duo) → weiter 410');
  r = await req('GET', '/vasen/voronoi-elfenbein');
  check(r.status === 200 && r.text.includes(`<link rel="canonical" href="${BASE_OEFF}/vasen/voronoi-elfenbein">`) && adr2.vasen['voronoi-elfenbein'] === 'VRNEU234',
    'neuer Entwurf mit Titel und Farbe eines versteckten: übernimmt dessen Adresse (200 statt 410)', [r.status, adr2.vasen['voronoi-elfenbein']]);
  check(adr2.vasen['twist-terrakotta'] === twist.id && adr2.vasen['twist-terrakotta-twneu234'] === 'TWNEU234' && (await req('GET', '/vasen/twist-terrakotta')).text.includes(`sku":"${twist.code}`)
    && adr2.vasen['orbit-salbei'] === orbit.id, 'gleichnamiger Entwurf neben einem sichtbaren: „-<id>“, die Adresse des sichtbaren bleibt; alte Adresse des umbenannten Orbit bleibt seine',
  Object.entries(adr2.vasen).filter(([k]) => /twist|orbit/.test(k)));
  // R3: Farbe aus dem Shop genommen → kein Preisblock (kein Streichpreis, kein „Aktionspreis bis“), kein „So bestellen“
  r = await req('GET', '/vasen/orbit-neu-salbei');
  const ot = text(haupt(r.text)), oProd = knoten(jsonLd(r.text), 'Product')[0];
  check(r.status === 200 && !/\d,\d\d €/.test(ot) && !/<s\b/.test(haupt(r.text)) && !/Niedrigster Preis|Aktionspreis|Lieferzeit:/.test(ot) && ot.includes('Derzeit nicht bestellbar.')
    && ot.includes('Im Konfigurator kannst du den Entwurf anpassen.') && !/kannst du ihn anpassen/.test(ot) && !/So setzt sich der Preis zusammen/.test(ot) && !oProd?.offers
    && /<meta name="description" content="[^"]*Im Konfigurator anpassen\.">/.test(r.text) && !/So bestellen/.test(r.text) && !/In den Warenkorb/.test(ot),
  'Farbe aus dem Shop genommen: kein Preis, kein Streichpreis, keine Lieferzeit, „Derzeit nicht bestellbar“, Beschreibung ohne „So bestellen“, kein Offer', ot.slice(0, 500));
  check(/<meta name="description" content="[^"]*Im Konfigurator anpassen\.">/.test((await req('GET', '/vasen/drop-staubblau')).text), 'Farbe auf Anfrage: Beschreibung ohne „So bestellen“');
  const liste2 = (await req('GET', '/vasen')).text;
  const karteVon = (html, href) => { const i = html.indexOf(`<a href="${href}">`); return i < 0 ? '' : html.slice(html.lastIndexOf('<li class="karte">', i), html.indexOf('</li>', i)); };
  const orbitKarte = text(karteVon(liste2, '/vasen/orbit-neu-salbei'));
  check(orbitKarte.includes('Derzeit nicht bestellbar') && !/\d,\d\d €/.test(orbitKarte), '/vasen: Karte des nicht bestellbaren Entwurfs ohne Preis, mit „Derzeit nicht bestellbar“', orbitKarte);
  // R2: Set mit einer Farbe auf Anfrage → /vasen ohne Betrag, wie die Set-Seite
  const anfKarte = text(karteVon(liste2, '/sets/mit-anfrage'));
  check(anfKarte.includes('Preis auf Anfrage') && !/\d,\d\d €|zusammen|Setpreis/.test(anfKarte) && /nur auf Anfrage/.test(text((await req('GET', '/sets/mit-anfrage')).text)),
    'Set mit Farbe auf Anfrage: Karte auf /vasen „Preis auf Anfrage“ statt einer Summe (Set-Seite: Preis nennen wir dir dann)', anfKarte);
  // SICHT-4: Set während einer Aktion wie /vasen/<slug>: je Vase Streichpreis und 30-Tage-Satz, „Aktionspreis bis“; Kauf-Link öffnet genau dieses Set
  r = await req('GET', '/sets/rippen-paar');
  const sv = r.text.slice(r.text.indexOf('<ul class="set-vasen">'), r.text.indexOf('</ul>', r.text.indexOf('<ul class="set-vasen">')));
  const twistRef = P.referenzpreis(posten(twistE));
  check(r.status === 200 && sv.includes(`<s aria-hidden="true">${P.fmt(twistRef.tiefst)}</s>`) && text(sv).includes(P.referenzText(twistRef.tiefst).replace(/\u00a0/g, ' '))
    && /Aktionspreise? bis \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr/.test(text(haupt(r.text))) && r.text.includes('href="/?set=ripp0001#sets">Set im Shop ansehen</a>') && !/Geheimaktion|Neukunden|Vorrat/.test(r.text),
  'Set während einer Aktion: je Vase Streichpreis und „Niedrigster Preis der letzten 30 Tage“, „Aktionspreis bis …“; „Set im Shop ansehen“ → /?set=<id>#sets', text(sv));

  console.log('\n— Wartungsmodus');
  r = await admin('POST', '/api/admin/settings', { wartung: { kennwort: 'pruef-kennwort-1', aktiv: true } });
  check(r.status === 200, 'Wartung an', r.json);
  for (const p of ['/vasen', '/vasen/twist-terrakotta', setLinks[0], '/vasen/voronoi-elfenbein']) {
    r = await req('GET', p, null, { accept: 'text/html' });
    check(r.status === 503 && !r.text.includes('Twist'), `${p} im Wartungsmodus → 503`, r.status);
  }
} catch (err) {
  fail++;
  console.log('  ✗ Abbruch:', err?.stack || err);
  console.log(log.slice(-3000));
}
console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
ende(fail ? 1 : 0);
