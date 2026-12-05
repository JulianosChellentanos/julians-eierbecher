# Startseite: Fotos, Szenen und Bilder

> Bildwelt der Startseite nach Chris' Entwurf: Hero, Kategorie-Kacheln, redaktionelles Banner, Story und die Bilder für Konfigurator-Formkacheln,
> Designkarten und Sets. Code: `public/js/ss-bilder.js`, `public/css/startseite-szenen.css`; Lizenz: [LICENSES.md](LICENSES.md).

## Grundsatz

Seit 03.12.2026 zeigen **Hero, Kategorie-Kacheln und Story Fotos**, seit 04.12.2026 auch das **Banner**: KI-Inszenierungen der formsam-Entwürfe, von formsam erstellt. Julian
schickte sechs Bilder („die die passen … aber ich will, dass es so clean bleibt“) samt Vorher/Nachher-Vorstellung der Kacheln; die Auswahl
und der Einbau folgen dem. Alles andere bleibt **gestaltet** aus echten Renders:

- **Fotos** zeigen nur Entwürfe, die es im Shop gibt, in Form und Shop-Farbe (Twist Terrakotta, Fjordwelle Salbei, Voronoi Elfenbein, Orbit
  Salbei, Flow Elfenbein) — **Oberfläche und Material nicht genau**: keine sichtbaren Druckschichten, eher matte Keramik-Anmutung, die Rippen der
  Fjordwelle anders als im Entwurf. Sie sind KI-Bilder und keine Produktfotos — jedes trägt sichtbar die Marke **„KI-Inszenierung“** (`.ki-tag`
  wie bei den Designkarten; Hero oben rechts — auch bei niedrigen Fenstern im ersten Blick —, Kacheln oben links, Story unten rechts), das
  Hero- und Story-Foto zusätzlich im Alternativtext (Hero seit 05.12.2026: „Drei Vasen von formsam – Twist, Fjordwelle und Voronoi – auf
  einem Sideboard (KI-Inszenierung)“, die sichtbare Marke daneben dann `aria-hidden`, damit sie nicht doppelt vorgelesen wird). Unter den Kacheln steht: „Fotos: KI-Inszenierungen der formsam-Entwürfe – Oberfläche und Details
  können abweichen, maßgeblich ist die 3D-Vorschau im Konfigurator.“ (wie früher `.scene-disclosure` der alten Seite).
- Die **Sets-Kachel** zeigt fest Orbit, Twist und Flow (das Trio). Werden Sets geändert, das Foto prüfen.
- **Szenen** (Sets, Designkarten): **Wand** als Verlauf `#efe7db → #e3d8c7 → #d3c5b1`, **Lichtstrahl** von oben, **Sideboard/Tisch**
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
| `foto-geschenk` | `05-geschenk-gravur` (4:3, Batch 2 vom 04.12.2026) — weiße Vase mit Rippen und Gravur „Für Mama“ in der Geschenkbox | 640, 960, 1280, 1720 | Banner „Mit persönlicher Gravur.“: rechts, halbe Breite (höchstens 860 px), volle Höhe; am Handy 4:3 unter dem Text |

Batch 2 (04.12.2026, JPG 3072 px, `tmp-tests/bilder-20261204/`): verwendet `05-geschenk-gravur` (Banner) sowie `03-set-column-freiform-orbit`
und `04-lifestyle-regal-fjordwelle-drop` (Sets, siehe unten). Nicht verwendet: `01-packshot-hammerschlag-kupfer` und `02-detail-drop-kirschrot`
(Produkt- bzw. Detailbild — kein Platz auf der Startseite ohne neuen Abschnitt). Aus Batch 1 nicht verwendet: `alltag-2` (Voronoi am Abend mit Lampe) — dunkle Abendstimmung direkt unter dem dunklen Banner wäre zu schwer, Voronoi steht schon
im Hero. Tausch gegen `foto-alltag`: Ausschnitte in `bauen.cjs` und der Alternativtext in `index.html`. Bekannt: ein feiner heller Halm
zwischen Hand und Voronoi-Rand im Hero-Foto (in Bildgröße kaum zu sehen).

### Fotos der Sets (seit 04.12.2026 abends)

Julian wollte die Fotos 03 und 04 bei Trio und Duo. Damit Foto und Inhalt übereinstimmen, wurden die Sets auf die Vasen der Fotos umgestellt
(Julians Wahl „Sets an Fotos anpassen“): **Trio** = Column in Matte Black (`graphit`), Freiform in Lavendel, Orbit in Matte White
(`elfenbein`); **Duo** = Fjordwelle in Salbei, Drop in Matte White. Column Schwarz, Orbit Weiß und Drop Weiß sind dafür neue
formsam-Entwürfe der Galerie (gleiche Form wie der kuratierte Entwurf, andere Farbe); Freiform und Fjordwelle sind die bestehenden.

| Datei | Quelle | Größen | Verwendung |
|---|---|---|---|
| `foto-set-trio` | `03-set-column-freiform-orbit`, quadratisch (x 0–2304, y 400–2704) | 600, 900, 1216 (+ `-mini` 192 px aus x 230–2130, y 700–2600) | Sets-Abschnitt: großes Bild beim Trio, Mini in der Set-Zeile |
| `foto-set-duo` | `04-lifestyle-regal-fjordwelle-drop`, quadratisch (x 0–2304, y 330–2634) | 600, 900, 1216 (+ `-mini` 192 px aus x 300–2200, y 700–2600) | dasselbe beim Duo |
| `public/img/studio/fdm-card-column-graphit-700` | **nicht aus dem Foto:** die gelbe KI-Karte `fdm-card-column` umgefärbt (`umfaerben-column.cjs`, Vase per Farbton/Sättigung maskiert) | 700 × 875 | Galerie-Bild des Entwurfs „Column“ in Matte Black |
| `public/img/studio/fdm-card-orbit-elfenbein-700` | `03`, 4:5 um die weiße Orbit (x 1240–2280, y 1190–2490) | 700 × 875 | Galerie-Bild „Orbit“ in Weiß |
| `public/img/studio/fdm-card-drop-elfenbein-700` | `04`, 4:5 um die weiße Drop (x 1184–2304, y 1180–2580) | 700 × 875 | Galerie-Bild „Drop“ in Weiß |

Werkzeug: `tmp-tests/bilder-20261204/bauen-sets.cjs` (`vorschau` = nur JPEG-Ausschnitte zum Ansehen). Die Galerie-Karten liegen unter
`/img/studio/` wie die übrigen KI-Karten: im Admin wählbar und automatisch als „KI-Inszenierung“ gekennzeichnet (`lib/galerie.js kiBild`).

**Zuordnung:** `js/ss-bilder.js SET_FOTOS` nennt je Foto die Vasen als „kuratierter Entwurf/Farbe“; `setFotoFuer(eintraege)` gibt das Foto
nur für ein Set aus genau diesen Vasen (Form, Maße und Oberfläche wie der kuratierte Entwurf, ohne Gravur, dazu die Farbe; Reihenfolge egal).
Stellt der Inhaber ein Set um, zeigt es wieder Szene bzw. Collage — nie ein Foto mit anderen Vasen. **Einbau:** `js/ss-designs.js setBild`:
großes Bild im Kasten der Szene (608/560, einspaltig quadratisch und höchstens 560 px breit, `object-fit: cover`), Kennzeichnung
„KI-Inszenierung“ unten rechts und im Alternativtext, darunter „Oberfläche und Details können abweichen, maßgeblich ist die 3D-Vorschau.
Pflanzen und Deko gehören nicht zum Set.“; in der Set-Zeile das Mini.

**Bekannte Abweichung:** Die schwarze Column auf dem Trio-Foto hat wellige Zickzack-Rippen über die Höhe; der Entwurf Column (Zylinder,
Zickzack, ohne Verdrehung) hat gerade, senkrechte Facetten. Deshalb der Abweichungs-Hinweis unter dem Foto und als Galerie-Bild die
umgefärbte gelbe Karte statt eines Ausschnitts aus dem Foto (Gegenprüfung 04.12.2026). Orbit und Drop in Weiß, Freiform und Fjordwelle
entsprechen den Entwürfen. Genauer ginge es nur mit einem neuen Foto mit gerader Column.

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
| `design-<id>` | die neun kuratierten Entwürfe aus `studio-designs.js` in genau ihrer Konfiguration und Farbe (Kupfer metallisch) | siehe bilder.json | Designkarten, Sets, Szene `karte` |
| `form-<id>` | Grundform der sechs Formen (Twist, Orbit, Flow, Drop, Column, Freiform) mit Höhe/Breite/Punkten, glatt, Sand | siehe bilder.json | Konfigurator, Schritt 01 Form |

Die vollständige Liste mit Maßen, Bytes, Konfigurationen und Alt-Texten führt `tmp-tests/redesign/bilder.json` (Austausch mit den anderen
Teams des Umbaus). Farben = echte Filamente aus dem Admin, die dem Entwurf am nächsten kommen.

## Szenen (`data-ss-szene`)

`js/ss-bilder.js` füllt jedes Element `<div class="ss-szene" data-ss-szene="<name>">` (auch später eingefügte; `fuelleSzenen(root)`):

| Name | Inhalt |
|---|---|
| `sets` | die Vasen eines Sets (`data-ss-set="<id>"`, sonst das erste aus `/api/startseite`), maßstäblich nach mm — **nur wenn alle Einträge einem kuratierten Entwurf entsprechen** (`bildFuerKonfig`), sonst bleibt die Wand leer; Sets mit Foto (`SET_FOTOS`) zeigen statt der Szene das Foto |
| `karte` | ein kuratierter Entwurf: `data-ss-design="<studioId>"` |
| `uhren` | nur Wand (es gibt noch keine Uhren) |

Ohne JavaScript oder bei unbekanntem Namen bleibt die reine CSS-Szene. Fehlt eine Bilddatei, verschwindet nur diese Vase.

**Leistung:** Sofort lädt das Hero-Foto (1440 px: 42 KB, 2×/breit: 61–100 KB; vorher drei Vasen-WebP + zwei SVG ≈ 50 KB), am Handy der
4:3-Ausschnitt (2×/3×: 25/46 KB). Die Kachel-Fotos sind lazy, liegen beim ersten Aufbau aber meist im Vorlade-Abstand und kommen gleich mit
(14–63 KB je Kachel nach Breite und Pixeldichte); die Story (21–61 KB) erst beim Scrollen. Alle mit festen Maßen (kein Layout-Sprung). Das
ausgeblendete KI-Bild des alten Heros (`fdm-collection.webp`) lädt weiterhin nicht (Platzhalter-`<source>`).

## Banner mit Gravur

Seit 04.12.2026 ein Foto (`foto-geschenk`, KI-Inszenierung, Kennzeichnung oben rechts und im Alternativtext): links die dunkle Fläche
(`--ss-banner-1 → --ss-banner-2`) mit weißem Text, rechts das Foto in halber Breite (höchstens 860 px) und voller Höhe, `object-fit: cover`;
der Text bleibt links der Mitte (`max-width: min(520px, 50vw − Rand − 40px)`). Bis 700 px: Text oben, darunter das Foto in 4:3. Vorher zeigte
das Banner eine Szene mit dem Render `banner-gravur` (Tropfen · Hammerschlag · Terrakotta mit echter Gravur „Für Mia“, Design-Code YM2-N28) —
Stand davor: Commit f608fd3.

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
