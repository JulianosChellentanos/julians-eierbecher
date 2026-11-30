# Desktop-Startseite: Szenen und Bilder

> Bildwelt der Desktop-Startseite (ab 701 px) nach Chris' Entwurf: Hero, Kategorie-Kacheln, redaktionelles Banner, Story und die Bilder für
> Konfigurator-Formkacheln, Designkarten und Sets. Code: `public/js/ss-bilder.js`, `public/css/startseite-szenen.css`; Lizenz: eigene
> Renders ([LICENSES.md](LICENSES.md)).

## Grundsatz

Es gibt keine Fotos und keine KI-Bilder in diesen Szenen. Jede Szene ist **gestaltet**:

- **Wand** als Verlauf `#efe7db → #e3d8c7 → #d3c5b1`, **Lichtstrahl** von oben (weiß, 55 % → 0 %, oben 52–80 %, unten 36–70 % der Breite,
  endet auf der Tischplatte), **Sideboard/Tisch** als Band `#cdbda8 → #b8a68f` mit heller Kante, **Schatten** je Vase als weicher Verlauf
  nach rechts unten — alles CSS (`.ss-szene`, `.ss-b-strahl`, `.ss-b-schatten`).
- **Vasen** sind Renders der **echten Konfigurator-Geometrie** (`geometry.js buildModel`, dieselbe Funktion wie Vorschau und Druckdatei)
  in genau einer bestellbaren Konfiguration, freigestellt als WebP mit Alpha. Jede Konfiguration ist über `POST /api/design` gültig
  (Prüfung `lib/eingaben.js pruefeKonfig`) und hat damit einen deterministischen Design-Code.
- **Deko:** Pampasgras (`pampas.svg`) und getrocknete Zweige ohne Blätter (`zweige.svg`) als zurückhaltende SVG-Zeichnungen. Keine Menschen,
  keine Pflanzen im Topf, keine fremden Logos.
- Die Schichtlinien sind im Render angedeutet (Normalen-Welle entlang der Höhe). In den großen Bildern ist ihr Abstand gröber als die echten
  Druckschichten, damit sie in der Bildgröße überhaupt sichtbar sind; die Form selbst ist maßstäblich.

## Bilder (`public/img/startseite/`)

Je Bild `<name>.webp` (2×) und `<name>-1x.webp` (1×, halbe Größe) für `srcset`. Höhe in Pixeln = 2×-Fassung.

| Datei | Konfiguration (Form · Oberfläche · Farbe · Höhe) | Design-Code | Verwendung |
|---|---|---|---|
| `hero-voronoi` | Flasche · Voronoi (skelett, 48 Zellen, 1,4 mm) · Elfenbein · 18 cm — **gleich dem kuratierten Entwurf „Voronoi“** | ABG-R6K | Hero (hinten links, mit Pampasgras), Kachel „Vasen gestalten“ |
| `hero-orbit` | Kugel · Rippen (72, 0,9 mm) · Sand · 11,5 cm | 35Y-49E | Hero (vorn, niedrig) |
| `hero-twist` | Flasche, Breite 0,85 · Wellen (28, 1,1 mm, Verlauf 0,3) · Mokka · 16 cm | R2W-SGH | Hero (rechts, mit Zweigen) |
| `banner-drop` | Tropfen · Hammerschlag (72 Schläge, 1,1 mm) · Terrakotta · 20 cm | GJH-CFF | Banner |
| `story-flow` | Kurve (Flow) · Glatt · Salbei · 20 cm, Schichtlinien betont | NU4-8Y2 | Story |
| `design-<id>` | die neun kuratierten Entwürfe aus `studio-designs.js` in genau ihrer Konfiguration und Farbe (Kupfer metallisch) | siehe bilder.json | Designkarten, Sets, Kachel „Beliebte Designs“, Szene `karte` |
| `form-<id>` | Grundform der sechs Formen (Twist, Orbit, Flow, Drop, Column, Freiform) mit Höhe/Breite/Punkten, glatt, Sand | siehe bilder.json | Konfigurator, Schritt 01 Form |
| `pampas.svg`, `zweige.svg` | Zeichnungen (Beige / Dunkelbraun) | — | Hero, Kacheln |

Die vollständige Liste mit Maßen, Bytes, Konfigurationen und Alt-Texten führt `tmp-tests/redesign/bilder.json` (Austausch mit den anderen
Teams des Umbaus). Farben = echte Filamente aus dem Admin, die dem Entwurf am nächsten kommen: Elfenbein statt „Weiß“, Sand statt „Greige“,
Mokka statt „Eiche“ (die Entwurfsfarben gibt es im Shop nicht).

**Abweichung vom Entwurf:** Chris beschreibt die hohe Hero-Vase als „Flow: schmaler Hals, weit ausladender Bauch, schlanker Fuß“. Die
Shop-Form „Flow“ (Kurve) ist aber tailliert mit weiter Öffnung. Gezeigt wird deshalb die Silhouette, die er beschreibt — der kuratierte
Entwurf „Voronoi“ (Flasche) in Elfenbein. Twist ist die Twist-Flasche mit Wellen statt Rippen, Orbit die Kugel mit Rippen statt Wellen.

## Szenen (`data-ss-szene`)

`js/ss-bilder.js` füllt jedes Element `<div class="ss-szene" data-ss-szene="<name>">` (auch später eingefügte; `fuelleSzenen(root)`):

| Name | Inhalt |
|---|---|
| `hero` | drei Vasen rechts (Mitte 63/77/89 % der Breite, 50/32/44 % der Höhe), Sideboard 19 %, Komposition auf 1440 px begrenzt |
| `banner` | dunkle Wand, Drop in Terrakotta bei 74 % |
| `story` | Salbei-Vase mit sichtbaren Schichtlinien |
| `kachel-gestalten`, `kachel-designs` | Voronoi mit Pampasgras; Orbit + Flow mit Zweigen (beides Galerie-Entwürfe) |
| `sets`, `kachel-sets` | die Vasen eines Sets (`data-ss-set="<id>"`, sonst das erste aus `/api/startseite`), maßstäblich nach mm — **nur wenn alle Einträge einem kuratierten Entwurf entsprechen** (`bildFuerKonfig`), sonst bleibt die Wand leer |
| `karte` | ein kuratierter Entwurf: `data-ss-design="<studioId>"` |
| `uhren` | nur Wand (es gibt noch keine Uhren) |

Ohne JavaScript oder bei unbekanntem Namen bleibt die reine CSS-Szene. Fehlt eine Bilddatei, verschwindet nur diese Vase.

**Leistung:** Der Hero lädt drei kleine WebP (1×: 28 + 11 + 11 KB, große Vase mit `fetchpriority="high"`) und zwei SVG; alles andere ist
`loading="lazy"` mit `width`/`height` (kein Layout-Sprung). Die 3D-Formenwelt der alten Startseite (`studio.js`, WebGL) lädt am Desktop nicht mehr,
und das ausgeblendete KI-Bild des alten Heros (`fdm-collection.webp`, 190 KB) bekommt ab 701 px über ein `<source media="(min-width: 701px)">`
einen 1×1-Platzhalter (am Handy unverändert). Gemessen bei 1440 × 900 ohne Cache (Testshop): vorher 2,76 MB beim Laden / 4,60 MB ganz
gescrollt, nachher 2,60 MB / 2,71 MB.

## Neu rendern

Die Werkzeuge liegen außerhalb des Repos (sie brauchen puppeteer-core): `tmp-tests/redesign/render/`.

1. Testshop mit dem Arbeitsstand starten: `CODE_DIR=<worktree> bash tmp-tests/review/sandbox.sh rd-a 4503`.
2. Aufträge in `auftraege.json` (Name, Konfiguration, Farbe/Hex, Finish, Zielhöhe 2×, Überabtastung, Schichtlinien) anpassen.
3. `render-vasen.mjs` nach `scratchpad/review/rd-a/` kopieren (dort liegt `lib.mjs`) und über die Chrome-Sperre starten:
   `bash tmp-tests/review/chrome-run.sh rd-a <kopie>/render-vasen.mjs tmp-tests/redesign/render/auftraege.json [name,…]`.
   Die Seite `/__render__` wird per Request-Interception eingespielt und lädt `/js/geometry.js` und three.js vom Testshop; Licht von links
   oben, Kamera 7° von oben, 14° Brennweite, Alpha-Hintergrund → `render/png/<name>.png`.
4. `python -I webp.py auftraege.json png <worktree>/public/img/startseite` schneidet auf den sichtbaren Bereich zu (unten bündig), skaliert
   (vormultipliziertes Alpha, Lanczos) und schreibt WebP 2×/1× (Qualität 80–86); Maße landen in `render/masse.json`.
5. Neue Maße in `ss-bilder.js` (`BILDER`) und `tmp-tests/redesign/bilder.json` übernehmen; `node tools/test-startseite-bilder.mjs`.
   Gleicher Dateiname → der Service Worker liefert ihn per stale-while-revalidate beim nächsten Aufruf aus.
