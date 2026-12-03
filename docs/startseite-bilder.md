# Startseite: Fotos, Szenen und Bilder

> Bildwelt der Startseite nach Chris' Entwurf: Hero, Kategorie-Kacheln, redaktionelles Banner, Story und die Bilder für Konfigurator-Formkacheln,
> Designkarten und Sets. Code: `public/js/ss-bilder.js`, `public/css/startseite-szenen.css`; Lizenz: [LICENSES.md](LICENSES.md).

## Grundsatz

Seit 03.12.2026 zeigen **Hero, Kategorie-Kacheln und Story Fotos**: KI-Inszenierungen der formsam-Entwürfe, von formsam erstellt. Julian
schickte sechs Bilder („die die passen … aber ich will, dass es so clean bleibt“) samt Vorher/Nachher-Vorstellung der Kacheln; die Auswahl
und der Einbau folgen dem. Alles andere bleibt **gestaltet** aus echten Renders:

- **Fotos** zeigen nur Entwürfe, die es im Shop gibt, in Form und Shop-Farbe (Twist Terrakotta, Fjordwelle Salbei, Voronoi Elfenbein, Orbit
  Salbei, Flow Elfenbein) — **Oberfläche und Material nicht genau**: keine sichtbaren Druckschichten, eher matte Keramik-Anmutung, die Rippen der
  Fjordwelle anders als im Entwurf. Sie sind KI-Bilder und keine Produktfotos — jedes trägt sichtbar die Marke **„KI-Inszenierung“** (`.ki-tag`
  wie bei den Designkarten; Hero oben rechts — auch bei niedrigen Fenstern im ersten Blick —, Kacheln oben links, Story unten rechts), das
  Story-Foto zusätzlich im Alternativtext. Unter den Kacheln steht: „Fotos: KI-Inszenierungen der formsam-Entwürfe – Oberfläche und Details
  können abweichen, maßgeblich ist die 3D-Vorschau im Konfigurator.“ (wie früher `.scene-disclosure` der alten Seite).
- Die **Sets-Kachel** zeigt fest Orbit, Twist und Flow (das Trio). Werden Sets geändert, das Foto prüfen.
- **Szenen** (Banner, Sets, Designkarten): **Wand** als Verlauf `#efe7db → #e3d8c7 → #d3c5b1`, **Lichtstrahl** von oben, **Sideboard/Tisch**
  als Band `#cdbda8 → #b8a68f`, **Schatten** je Vase — alles CSS (`.ss-szene`, `.ss-b-strahl`, `.ss-b-schatten`). **Vasen** sind Renders der
  **echten Konfigurator-Geometrie** (`geometry.js buildModel`, dieselbe Funktion wie Vorschau und Druckdatei) in genau einer bestellbaren
  Konfiguration, freigestellt als WebP mit Alpha; jede Konfiguration ist über `POST /api/design` gültig (`lib/eingaben.js pruefeKonfig`).
- Die gezeichnete Hero-Szene (Voronoi, Orbit, Twist mit Pampasgras/Zweigen als SVG aus der Vasenöffnung), die Kachel-Szenen und die
  Story-Vase (Flow in Salbei) wurden dafür entfernt — samt `hero-*`, `story-flow`, `pampas.svg`, `zweige.svg` und der Deko-Lage
  (`OEFFNUNG`, `dekoLage`). Stand davor: Commit 16aa628.

## Fotos (`public/img/startseite/foto-*.webp`)

Quelle: sechs PNG 3840 × 2160 bzw. 2592 × 3456 von Julian (03.12.2026: `hero`, `alltag-1`, `alltag-2`, `kachel-1-gestalten`,
`kachel-2-designs`, `kachel-3-sets`). Umgerechnet mit sharp (Lanczos, WebP Qualität 74–76, `effort` 6) in mehrere Breiten für `srcset`;
Werkzeug außerhalb des Repos: `tmp-tests/bilder-20261203/bauen.cjs` (Originale daneben unter `png/`).

| Datei | Quelle | Breiten (w) | Verwendung |
|---|---|---|---|
| `foto-hero` | `hero` (16:9) — Twist, Fjordwelle, Voronoi auf dem Sideboard, eine Hand greift zur Vase | 960, 1440, 1920, 2880 | Hero ab 861 px; LCP-Bild (1440: 42 KB) |
| `foto-hero-schmal` | 4:3-Ausschnitt um die Vasen (x 960–3840, volle Höhe) | 480, 780, 1170, 1560 | Hero bis 860 px als Band über dem Text (`<source media>`) |
| `foto-kachel-gestalten` | `kachel-1-gestalten` (3:4) — Twist halb als Gitternetz, halb gedruckt | 480, 720, 960 | Kachel „Vasen gestalten“ |
| `foto-kachel-designs` | `kachel-2-designs` (3:4) — Orbit und Flow am Fenster | 480, 720, 960 | Kachel „Beliebte Designs“ |
| `foto-kachel-sets` | `kachel-3-sets` (3:4) — Orbit, Twist, Flow (wie das Trio) | 480, 720, 960 | Kachel „Sets“ |
| `foto-alltag` | `alltag-1`, Ausschnitt 15:14 wie der Story-Kasten (x 304–2618) — Twist auf dem Frühstückstisch | 660, 1000, 1320 | Story ab 701 px |
| `foto-alltag-handy` | `alltag-1`, Ausschnitt 4:5 um die Vase (x 691–2419) | 480, 720, 1080 | Story bis 700 px (`<source media>`) |

Nicht verwendet: `alltag-2` (Voronoi am Abend mit Lampe) — dunkle Abendstimmung direkt unter dem dunklen Banner wäre zu schwer, Voronoi steht schon
im Hero. Tausch gegen `foto-alltag`: Ausschnitte in `bauen.cjs` und der Alternativtext in `index.html`. Bekannt: ein feiner heller Halm
zwischen Hand und Voronoi-Rand im Hero-Foto (in Bildgröße kaum zu sehen).

Ausschnitte statt `object-fit`-Anschnitt, wo der Kasten ein anderes Format hat (Hero bis 860 px, Story): so stimmen `sizes` und die geladene
Datei (vorher wurde das Story-Foto 1,5–2,2-fach hochskaliert).

**Einbau:** statisch in `index.html` (`<img class="ss-b-foto-bild">` mit `width`/`height`, `srcset`, `sizes`; Hero mit `fetchpriority="high"`,
alles andere `loading="lazy"`), `object-fit: cover` (`css/startseite-szenen.css`, Abschnitt „Fotos“). Hero: über die ganze Breite, Text links
auf der freien Wand; **bis 860 px** zuerst das Foto als 4:3-Band (höchstens die halbe Fensterhöhe), darunter der Text — daneben hätte er keinen
Platz (bei 701–790 px liefen Unterzeile und Knopf in die Twist-Vase); **ab 1441 px** in voller Höhe (760 px, 1351 px breit) rechtsbündig, links läuft die Wand als Verlauf weiter
(`#e8dcd0 → #dccec0`, wie die linke Bildkante) und das Foto blendet über 18 % seiner Breite hinein — sonst fielen oben die Rispen und unten
die Vasenfüße weg. Kacheln wie in Julians Vorstellung: Foto füllt die Kachel, unten der helle Verlauf mit Titel und Link; am Handy und bis
1023 px im Format der Fotos (3:4, nichts beschnitten, Vasenfüße über dem Text), dort Kennzeichnung kleiner und Verlauf etwas höher (Dachzeile
≥ 4,5:1). Bis ein Foto da ist, steht ein ruhiger Wandton.

## Renders (`public/img/startseite/`)

Je Bild `<name>.webp` (2×) und `<name>-1x.webp` (1×, halbe Größe) für `srcset`. Höhe in Pixeln = 2×-Fassung.

| Datei | Konfiguration (Form · Oberfläche · Farbe · Höhe) | Design-Code | Verwendung |
|---|---|---|---|
| `banner-gravur` | Tropfen · Hammerschlag (72 Schläge, 1,1 mm) · Terrakotta · 20 cm · **Gravur „Für Mia“** (Schrift Modern, geprägt, 12 mm, Höhe 58 %) | YM2-N28 | Banner |
| `design-<id>` | die neun kuratierten Entwürfe aus `studio-designs.js` in genau ihrer Konfiguration und Farbe (Kupfer metallisch) | siehe bilder.json | Designkarten, Sets, Szene `karte` |
| `form-<id>` | Grundform der sechs Formen (Twist, Orbit, Flow, Drop, Column, Freiform) mit Höhe/Breite/Punkten, glatt, Sand | siehe bilder.json | Konfigurator, Schritt 01 Form |

Die vollständige Liste mit Maßen, Bytes, Konfigurationen und Alt-Texten führt `tmp-tests/redesign/bilder.json` (Austausch mit den anderen
Teams des Umbaus). Farben = echte Filamente aus dem Admin, die dem Entwurf am nächsten kommen.

## Szenen (`data-ss-szene`)

`js/ss-bilder.js` füllt jedes Element `<div class="ss-szene" data-ss-szene="<name>">` (auch später eingefügte; `fuelleSzenen(root)`):

| Name | Inhalt |
|---|---|
| `banner` | dunkle Wand, Drop in Terrakotta mit Gravur „Für Mia“ bei 74 % (`role="img"`, Name nennt die Gravur) |
| `sets` | die Vasen eines Sets (`data-ss-set="<id>"`, sonst das erste aus `/api/startseite`), maßstäblich nach mm — **nur wenn alle Einträge einem kuratierten Entwurf entsprechen** (`bildFuerKonfig`), sonst bleibt die Wand leer |
| `karte` | ein kuratierter Entwurf: `data-ss-design="<studioId>"` |
| `uhren` | nur Wand (es gibt noch keine Uhren) |

Ohne JavaScript oder bei unbekanntem Namen bleibt die reine CSS-Szene. Fehlt eine Bilddatei, verschwindet nur diese Vase.

**Leistung:** Sofort lädt das Hero-Foto (1440 px: 42 KB, 2×/breit: 61–100 KB; vorher drei Vasen-WebP + zwei SVG ≈ 50 KB), am Handy der
4:3-Ausschnitt (2×/3×: 25/46 KB). Die Kachel-Fotos sind lazy, liegen beim ersten Aufbau aber meist im Vorlade-Abstand und kommen gleich mit
(14–63 KB je Kachel nach Breite und Pixeldichte); die Story (21–61 KB) erst beim Scrollen. Alle mit festen Maßen (kein Layout-Sprung). Das
ausgeblendete KI-Bild des alten Heros (`fdm-collection.webp`) lädt weiterhin nicht (Platzhalter-`<source>`).

## Banner mit Gravur

Die Banner-Vase trägt eine **echte Gravur aus dem Konfigurator-Modell**: `buildModel` mit Text, Schrift (`/fonts/helvetiker_bold.typeface.json`,
Ersatz `droid_sans`, geladen über `modelfactory.js loadFont`) und dem feinsten Raster der Druckdatei (`exportRes`) — dieselbe Gravurlogik
(`textrelief.js`) wie Vorschau und STL. Text „Für Mia“ wie im Entwurf (kein echter Name), Stil „Geprägt“ (erhaben, liest sich auf dem
Hammerschlag besser als „Gestanzt“; Proben: Gestanzt, Schild, glatte Wand mit Modern/Edel), 12 mm, Höhe 58 % der Vase; der Konfigurator
erlaubt die Kombination ohne Hinweis (kein Voronoi, Tiefe ≤ 2,5 mm, Wand an der Stelle flach genug). Vorne (θ = 0) liegt in `geometry.js`
auf +z, also zur Kamera. Licht für dieses Bild etwas steiler von links oben (`licht` im Auftrag: `keyPos [-0.6, 0.95, 0.3]`, Hauptlicht 2,7,
Himmel 0,45, Aufhellung 0,22), damit die Buchstaben im dunklen Banner Schatten werfen. Größe wie das alte Banner-Bild (335 × 740, 2× ≈ 36 KB,
1× ≈ 11 KB). Der Name der Szene nennt die Gravur (`role="img"`, `aria-label`).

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
5. Neue Maße in `ss-bilder.js` (`BILDER`) und `tmp-tests/redesign/bilder.json` übernehmen; `node tools/test-startseite-bilder.mjs`.
   Gleicher Dateiname → der Service Worker liefert ihn per stale-while-revalidate beim nächsten Aufruf aus.
