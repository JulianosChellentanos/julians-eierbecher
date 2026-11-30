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
  keine Pflanzen im Topf, keine fremden Logos. Die Deko **kommt aus der Öffnung** (siehe „Deko in der Vase“) — nie vor dem Vasenkörper
  oder quer über den Rand.
- Die Schichtlinien sind im Render angedeutet (Normalen-Welle entlang der Höhe). In den großen Bildern ist ihr Abstand gröber als die echten
  Druckschichten, damit sie in der Bildgröße überhaupt sichtbar sind; die Form selbst ist maßstäblich.

## Bilder (`public/img/startseite/`)

Je Bild `<name>.webp` (2×) und `<name>-1x.webp` (1×, halbe Größe) für `srcset`. Höhe in Pixeln = 2×-Fassung.

| Datei | Konfiguration (Form · Oberfläche · Farbe · Höhe) | Design-Code | Verwendung |
|---|---|---|---|
| `hero-voronoi` | Flasche · Voronoi (skelett, 48 Zellen, 1,4 mm) · Elfenbein · 18 cm — **gleich dem kuratierten Entwurf „Voronoi“** | ABG-R6K | Hero (hinten links, mit Pampasgras), Kachel „Vasen gestalten“ |
| `hero-orbit` | Kugel · Rippen (72, 0,9 mm) · Sand · 11,5 cm | 35Y-49E | Hero (vorn, niedrig) |
| `hero-twist` | Flasche, Breite 0,85 · Wellen (28, 1,1 mm, Verlauf 0,3) · Mokka · 16 cm | R2W-SGH | Hero (rechts, mit Zweigen) |
| `banner-gravur` | Tropfen · Hammerschlag (72 Schläge, 1,1 mm) · Terrakotta · 20 cm · **Gravur „Für Mia“** (Schrift Modern, geprägt, 12 mm, Höhe 58 %) | YM2-N28 | Banner (ersetzt `banner-drop` ohne Gravur) |
| `story-flow` | Kurve (Flow) · Glatt · Salbei · 20 cm, Schichtlinien betont | NU4-8Y2 | Story |
| `design-<id>` | die neun kuratierten Entwürfe aus `studio-designs.js` in genau ihrer Konfiguration und Farbe (Kupfer metallisch) | siehe bilder.json | Designkarten, Sets, Kachel „Beliebte Designs“, Szene `karte` |
| `form-<id>` | Grundform der sechs Formen (Twist, Orbit, Flow, Drop, Column, Freiform) mit Höhe/Breite/Punkten, glatt, Sand | siehe bilder.json | Konfigurator, Schritt 01 Form |
| `pampas.svg`, `zweige.svg` | Zeichnungen (Beige / Dunkelbraun), 300 × 1000, Vasenrand bei y 400 | — | Hero, Kacheln |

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
| `banner` | dunkle Wand, Drop in Terrakotta mit Gravur „Für Mia“ bei 74 % (`role="img"`, Name nennt die Gravur) |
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

## Banner mit Gravur

Die Banner-Vase trägt eine **echte Gravur aus dem Konfigurator-Modell**: `buildModel` mit Text, Schrift (`/fonts/helvetiker_bold.typeface.json`,
Ersatz `droid_sans`, geladen über `modelfactory.js loadFont`) und dem feinsten Raster der Druckdatei (`exportRes`) — dieselbe Gravurlogik
(`textrelief.js`) wie Vorschau und STL. Text „Für Mia“ wie im Entwurf (kein echter Name), Stil „Geprägt“ (erhaben, liest sich auf dem
Hammerschlag besser als „Gestanzt“; Proben: Gestanzt, Schild, glatte Wand mit Modern/Edel), 12 mm, Höhe 58 % der Vase; der Konfigurator
erlaubt die Kombination ohne Hinweis (kein Voronoi, Tiefe ≤ 2,5 mm, Wand an der Stelle flach genug). Vorne (θ = 0) liegt in `geometry.js`
auf +z, also zur Kamera. Licht für dieses Bild etwas steiler von links oben (`licht` im Auftrag: `keyPos [-0.6, 0.95, 0.3]`, Hauptlicht 2,7,
Himmel 0,45, Aufhellung 0,22), damit die Buchstaben im dunklen Banner Schatten werfen. Größe wie das alte Banner-Bild (335 × 740, 2× ≈ 36 KB,
1× ≈ 11 KB). Der Name der Szene nennt die Gravur (`role="img"`, `aria-label`).

## Deko in der Vase

Halme und Zweige liegen auf einer Ebene **hinter** dem Vasenbild (`.ss-b-deko` z-index 1, Bild 2) und kommen aus der Öffnung:

- **Zeichnung:** viewBox 300 × 1000, der Vasenrand ist die Linie y = 400. Dort laufen alle Halme bzw. Äste gebündelt durch x = 150 ± `bund`
  (Pampas 11, Zweige 7, samt Strich); darüber fächern sie auf, darunter stehen sie in der Vase (bis y 1000, gekreuzt wie in einem Flaschenhals).
  Nichts außer diesen Stielen reicht unter den Rand. Werkzeug: `tmp-tests/redesign/render/deko-zeichnen.mjs`.
- **Öffnung je Vase** (`ss-bilder.js OEFFNUNG`, gemessen, nicht geschätzt): `oeffnung-messen.mjs` liest das gerenderte 2×-Bild — oberste
  deckende Zeile = Oberkante des Rands (y), Außenkanten des Rands darunter (Mitte x, Außenweite) — und rechnet die lichte Weite aus der
  Außenweite × Öffnung innen / Rand außen (`geometry.js` `openingDiameter`, `outerRadiusAt(1)`, gleiche Konfiguration). Bei 7° Kamera
  über der Bildmitte sieht man den Rand fast genau von der Seite (≈ 0,7°): die Öffnung ist eine Linie, die Stiele verschwinden genau dort.
- **Lage** (`dekoLage(bild, deko, ueber)`): Bund auf der Oberkante des Rands, mittig, höchstens 80 % der lichten Weite breit (sonst kleiner);
  `ueber` = Höhe der Fläche über dem Rand in Bildhöhen (Pampas 0,66, Zweige 0,72; Kachel „Vasen gestalten“ 0,42, damit die Rispen nicht
  oben anstoßen). Unter dem Boden (5 % über der Bildunterkante) schneidet `clip-path` ab — nie auf dem Tisch. Alles in % der Vasen-Box,
  also bei jeder Breite stimmig (geprüft bei 1920, 1440, 1280, 1024, 768 px: Bund auf dem Rand ± 1 px, innerhalb der Öffnung).
- **Voronoi:** Durch offene Zellen sieht man die Stiele in der Vase (dort, wo Vorder- und Rückwand offen sind); geschlossene Wände verdecken sie.
- Vasen ohne gemessene Öffnung bekommen keine Deko.

## Neu rendern

Die Werkzeuge liegen außerhalb des Repos (sie brauchen puppeteer-core): `tmp-tests/redesign/render/`.

1. Testshop mit dem Arbeitsstand starten: `CODE_DIR=<worktree> bash tmp-tests/review/sandbox.sh rd-a 4503` (anderer Name/Port:
   `PROFIL=<name> SHOP=http://127.0.0.1:<port>` vor dem Aufruf in 3., Ausgabeordner für Proben mit `AUSGABE=<ordner>`).
2. Aufträge in `auftraege.json` (Name, Konfiguration samt Gravur, Farbe/Hex, Finish, Zielhöhe 2×, Überabtastung, Schichtlinien, optional
   `exportRes` und `licht`) anpassen.
3. `render-vasen.mjs` nach `scratchpad/review/rd-a/` kopieren (dort liegt `lib.mjs`) und über die Chrome-Sperre starten:
   `bash tmp-tests/review/chrome-run.sh rd-a <kopie>/render-vasen.mjs tmp-tests/redesign/render/auftraege.json [name,…]`.
   Die Seite `/__render__` wird per Request-Interception eingespielt und lädt `/js/geometry.js` und three.js vom Testshop; Licht von links
   oben, Kamera 7° von oben, 14° Brennweite, Alpha-Hintergrund → `render/png/<name>.png`.
4. `python -I webp.py auftraege.json png <worktree>/public/img/startseite` schneidet auf den sichtbaren Bereich zu (unten bündig), skaliert
   (vormultipliziertes Alpha, Lanczos) und schreibt WebP 2×/1× (Qualität 80–86); Maße landen in `render/masse.json`. Ohne Python/PIL dasselbe
   mit sharp: `node webp.mjs auftraege.json png <worktree>/public/img/startseite [name,…]` (schreibt `masse.json` fort).
   Bei Vasen mit Deko danach die Öffnung neu messen (`node oeffnung-messen.mjs <worktree> <namen>`) und `OEFFNUNG` übernehmen.
5. Neue Maße in `ss-bilder.js` (`BILDER`) und `tmp-tests/redesign/bilder.json` übernehmen; `node tools/test-startseite-bilder.mjs`.
   Gleicher Dateiname → der Service Worker liefert ihn per stale-while-revalidate beim nächsten Aufruf aus.
