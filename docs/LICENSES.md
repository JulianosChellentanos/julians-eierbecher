# Lizenzen der eingebundenen Assets

Alle eingebundenen Fremd-Assets sind frei für private & kommerzielle Nutzung.

## Marke (`public/img/brand/`, `public/img/icons/`, `public/favicon.ico`)
Eigene Entwürfe von Julian (formsam) — nicht frei, alle Rechte vorbehalten. Leitfaden: [marke.md](marke.md).

## Startseiten-Bilder (`public/img/startseite/`)
- **Renders** (`design-*`, `form-*`): eigene Renders von formsam — nicht frei, alle Rechte vorbehalten. Vasen aus der eigenen
  Konfigurator-Geometrie (`public/js/geometry.js`) mit three.js (MIT) gerendert; keine Fremdbilder.
- **Fotos** (`foto-*`: Hero, Kategorie-Kacheln, Banner, Story, Sets Trio und Duo; dazu die Galerie-Karten
  `public/img/studio/fdm-card-{orbit-elfenbein,drop-elfenbein}-700.webp` als Ausschnitte daraus und `fdm-card-column-graphit-700.webp`, die
  umgefärbte KI-Karte `fdm-card-column`): KI-Inszenierungen der formsam-Entwürfe, von formsam selbst mit einem KI-Bildgenerator
  erstellt und am 03.12. bzw. 04.12.2026 übergeben — auf der Seite sichtbar als „KI-Inszenierung“ gekennzeichnet. Welcher Generator und unter welchen
  Nutzungsbedingungen, ist hier nicht festgehalten.

Herkunft, Konfigurationen und Größen: [startseite-bilder.md](startseite-bilder.md).

## HDRI-Szenen (`public/env/`)
Quelle: [Poly Haven](https://polyhaven.com) — Lizenz: **CC0** (Public Domain, keine Namensnennung nötig)
- lebombo, comfy_cafe, warm_restaurant_night, spruit_sunrise (je 1k .hdr; lythwood_room am 05.12.2026 entfernt, nur noch im Git-Verlauf)
- Textur wood_table_001 (Holztisch, CC0)

## Schriften (`public/fonts/`)
- Fraunces, Inter (Web-Fonts, auch Hausschriften der Marke) — SIL Open Font License 1.1 (Einbetten in PDFs erlaubt)
- helvetiker, optimer, gentilis, droid sans/serif (three.js-Beispielfonts) — Apache 2.0 / OFL
- **Marcellus** (© Astigmatic) — [SIL OFL 1.1](https://openfontlicense.org), konvertiert zu typeface.json
- **Great Vibes** (© TypeSETit) — [SIL OFL 1.1](https://openfontlicense.org), konvertiert zu typeface.json
- **Jost** (© 2020 The Jost Project Authors, Owen Earl / indestructible type) — SIL OFL 1.1, Lizenztext `public/fonts/jost-OFL.txt`.
  Quelle: offizielles Google-Fonts-Repository `github.com/google/fonts`, `ofl/jost/Jost[wght].ttf` (SHA-256 `6343b709…0213076`), selbst
  gehostet als `public/fonts/jost-latin.woff2`: Teilmenge Latein (U+0020–007E, U+00A0–00FF, Satzzeichen, €, Pfeile), Gewichtsachse auf
  300–500 begrenzt (fontTools subset + varLib.instancer, 24 KB). Desktop-Startseite (Überschriften, Navigation, Knöpfe, Preise); Belege,
  PDFs und Mails behalten ihre Schriften. Kein Abruf bei fonts.googleapis.com.

## Bibliotheken (`public/vendor/`)
- three.js r160 inkl. OrbitControls, FontLoader, RGBELoader, RoomEnvironment — MIT
