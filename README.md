# formsam — Vasen selbst gestalten

**Sorgsam geformt. Auf dich zugeschnitten.** — Web-Konfigurator und Shop für individuell gestaltete, 3D-gedruckte **Vasen**.
Du entwirfst Form, Oberfläche, Farbe und Gravur live in 3D; gedruckt wird erst, wenn bestellt wird — einzeln, in Deutschland, aus PLA.

Marke, Farben, Schriften und Logo-Dateien: [docs/marke.md](docs/marke.md).

> **Eierbecher sind per Schalter deaktiviert** (Admin → System → „Eierbecher als Produkt anbieten“, Standard: aus).
> Code, Geometrie, alte Bestellungen und gespeicherte Designs bleiben erhalten; der Server nimmt Eierbecher-Positionen
> nicht an, solange der Schalter aus ist. Einschalten macht das Produkt ohne Code-Änderung wieder bestellbar.

![Konfigurator](docs/screenshot-configurator.png)
![Vase](docs/screenshot-vase.png)
![Formen-Editor](docs/screenshot-editor.png)

## Studio-Redesign

Interaktive 3D-Formenwelt mit sechs direkt übernehmbaren Entwürfen, Live-Silhouetteneditor, KI-Produktfotos auf Basis der tatsächlichen Modelle, Scroll-Animationen, Darkmode und responsivem Layout. Die Szenen pausieren außerhalb des Sichtbereichs und respektieren reduzierte Bewegung. Gestaltung und Bildherkunft: [docs/studio-redesign.md](docs/studio-redesign.md).
Seit der Handy-Fassung der neuen Startseite (01.12.2026) lädt die Startseite diese Formenwelt, die Oberflächen-Story und den Darkmode auf keiner
Breite mehr (siehe „Startseite“); ihre Abschnitte sind seit dem 05.12.2026 aus `public/index.html` entfernt, die Dateien (`studio.js`,
`mobile-home.js` …) am 05.12.2026 mit Julians OK gelöscht — im Git bis Commit `c122918` (siehe „Aufräumen“ unten).

## Startseite

**Eine Gestaltung für alle Breiten** (seit dem Handy-Gerüst, 30.11.2026, Plan `tmp-tests/redesign/handy-plan.md`): Die Startseite zeigt auf
dem Desktop wie auf dem Handy die Neugestaltung nach Chris' Entwurf (Laptop 1440 px, Raster 1360 px): Aktionsleiste, Kopf (Logo, Navigation
„Vasen gestalten · Beliebte Designs · Sets · Entdecken“, Suche, Konto, Warenkorb), Hero, USP-Leiste, Konfigurator
(`#konfigurator`, Sprungziel `#gestalten`), Kategorie-Kacheln, „Meistgeliebte Designs“, Sets (`#sets`), Bewertungen, Siegel/Presse,
redaktionelles Banner, Story, Aktionsblock, „formsam bei dir zuhause“ (nur eingeschaltet), Kontakt, Fuß — in dieser festen Reihenfolge. Ab 701 px gilt alles
unverändert (pixelgleich zum Stand davor); bis 700 px steht dieselbe Seite einspaltig und handygerecht angeordnet in je einem Block
`@media (max-width: 700px)` am Ende der zuständigen Startseiten-Datei. Die alte Handy-Startseite (`mobile.css`, `mobile-home.js`,
3D-Formenwelt `studio.js`, `surface-story.js`) lädt nicht mehr und ist seit dem 05.12.2026 gelöscht (Julians OK, im Git bis `c122918`);
ihre Abschnitte sind seit dem 05.12.2026 aus dem HTML entfernt (Audit,
Aufräumen: zweite H1, doppelte Story, FAQ-Kopie, alter Kopf und Fuß); übrig sind nur die unsichtbaren Stellvertreter-Knöpfe
`.ss-alt-knoepfe` (`#account-btn`, `#cart-btn`, `#cart-count`), die Kopf, Menü-Blatt, Suche und Empfehlungsprogramm per `.click()` auslösen.

- **Aufbau:** Bausteine der neuen Gestaltung tragen historisch `.nur-desktop` (heißt nur so, sichtbar auf allen Breiten), Klassen mit
  Präfix `ss-`; `<body class="ss">`. Sichtbarkeit je Breite nur über `.ss-nur-handy` (ab 701 px aus) und `.ss-ab-701` (bis 700 px aus). Alte
  Abschnitte gibt es nicht mehr (seit 05.12.2026). Es gibt **einen** Konfigurator und **einen** Satz Dialoge.
  `#entwuerfe` und `#geld-verdienen` zieht `js/startseite.js` an ihre Plätze (alle Breiten); „Alle Entwürfe“ erscheint nach „Alle Designs
  ansehen“ bzw. über `/entwuerfe`, `/?entwurf=`, `/?von=` (`body.ss-alle-designs`).
- **Laden:** `css/startseite.css`, `startseite-dialoge.css` (direkt danach: Dialoge und Toast), `-szenen`, `-konfigurator`, `-designs`,
  `-vertrauen` ohne `media`; Jost vorgeladen, `startseite.js` und `ss-bilder.js` per `modulepreload` (Fraunces lädt die Startseite nicht mehr: `--serif` = Jost im `body.ss`-Block). Das
  Lade-Skript am Ende von `index.html` importiert immer `js/startseite.js` (Kopf, Menü-Blatt, Suche, Fuß, Plätze, Bereichsmodule `ss-*.js`).
  Das Hero-Foto steht **statisch** im HTML (`<picture>` mit eigenem Handy-Ausschnitt, `fetchpriority="high"`) — der Browser findet das
  größte Bild beim Lesen des HTML statt erst nach der Modulkette; `tools/test-startseite.mjs` prüft das Markup.
- **Grenze 701 px:** Die Bedienung des Konfigurators wird beim Laden nach der Breite gewählt (bis 700 px Reiter, Weiter-Knöpfe, Preisleiste
  `#mobile-bar` und Vorschau-Einstellungen des Handys — `app.js IS_PHONE`, `mobile.js`, `galerie.js`; ab 701 px alle Schritte). Überschreitet
  die Breite die Grenze (Handy gedreht, Fenster gezogen, Zoom), lädt die Seite deshalb neu: 300 ms nach der letzten Änderung, nicht während
  ein Dialog (auch das Menü-Blatt) oder die Vollbild-Vorschau offen ist (dann beim Schließen) und nicht beim Drucken. Der Entwurf bleibt
  (`app.js` sichert ihn, `pagehide`), Warenkorb und Anmeldung ohnehin; die Seite springt an den Abschnitt zurück, in dem man war — jetzt an
  jeden (`sessionStorage` `ovju-fassungswechsel`, gelesen im Früh-Skript), sonst nach oben. **Allein die Höhe wechselt nichts:** Unter
  701 px hängt keine Regel an der Fensterhöhe (die Bildschirmtastatur verkleinert in manchen Browsern das Fenster, z. B. 390 × 420; dazu
  `interactive-widget=resizes-visual` im viewport-Meta), Drehen unter 701 px (568 × 320, 640 × 360, 667 × 375) behält die Handy-Fassung
  ohne Neuladen.
- **Kein Dunkelmodus** auf der Startseite (alle Breiten hell, `color-scheme: light`, beide `theme-color` Weiß — `app.js syncThemeBtn` überschreibt
  sie auf `body.ss` nicht mehr mit dem Grund der alten Seite `#f8f6f0`). Das Früh-Skript setzt kein
  `html.dark` mehr und entfernt eine früher gespeicherte Hell/Dunkel-Wahl (`ovju-theme`, Schalter der alten Handy-Seite) einmal — sonst
  hielte sie die Rechtsseiten (`lib/legal.js`) dauerhaft fest, ohne dass man sie noch ändern könnte; danach folgen sie dem System.
- **Niedrige Fenster ab 701 px** (bis 500 px hoch: Handy quer wie 844 × 390, 932 × 430, 740 × 360, kleines Laptop-Fenster): Desktop-Fassung,
  aber der Kopf klebt nicht (`--ss-kopf-oben: 0`, danach richten sich klebende Teile und Sprungziele), die Live-Vorschau klebt nur in ihrer
  eigenen Spalte und ist so hoch wie das Fenster − 48 px; bis 860 px Breite stehen Vorschau und Schritte nebeneinander, die Preisleiste ist
  flacher (≈ 64 px). Diese Regeln gelten nur ab 701 px (`@media (min-width: 701px) and (max-height: 500px)`).
- **Handy (bis 700 px) — Gerüst:**
  - *Token* (`css/startseite.css`, Block „Handy“): Rand 20 px (bis 359 px 16), Abschnittsabstand 56 (48) px, Kopf 56 + 1 px, Leiste 36 px,
    kleinste Trefferfläche 44 px (`--ss-ziel`), Knöpfe 52 px; H1 `clamp(38px, 11.5vw, 52px)`, H2 `clamp(28px, 8.2vw, 34px)`, Eyebrow 11 px.
    Knöpfe untereinander über die volle Breite, Chips 44 px, Eingabefelder 16 px (kein iOS-Zoom), Kopfzeilen einspaltig. Hilfsklasse
    `.ss-wischreihe` (waagerecht im eigenen Behälter, `scroll-snap`, randlos, die nächste Karte lugt hervor; Breite `--ss-wisch-breite`).
  - *Leiste:* eine Zeile, 36 px; „3D-gedruckt in Deutschland ·“ steht erst ab 500 px mit drin (beide Teile ≈ 445 px breit), darunter nur
    „Lieferung in 5–8 Werktagen“.
  - *Kopf:* klebt; Menü-Knopf, Logo, Such-Knopf, Konto (auch bei 320 px), Warenkorb — je 44 × 44. Im angedockten Konfigurator
    (`body.konf-stuck`) gleitet er in 200 ms nach oben weg und ist dann unsichtbar (nicht fokussierbar); beim Verlassen kommt er zurück —
    nach oben wie nach unten: `mobile.js` lässt `konf-stuck` unterhalb des Konfigurators stehen, deshalb zählt dort `body.m-konf-out`
    (gesetzt, sobald die Preisleiste ausfährt; siehe „Zusammenführung“).
  - *Menü-Blatt:* `<dialog id="ss-menue-blatt">` mit `showModal()` außerhalb des Kopfs (Top Layer über allen festen Leisten, Hintergrund
    inert, Fokus bleibt im Blatt und geht danach an den Menü-Knopf zurück), von links, höchstens 360 px breit. Die Navigation des Kopfs
    (`nav.ss-nav` samt Entdecken-Liste — ein Markup für alle Breiten) wird beim Öffnen hineingehängt und beim Schließen zurück; die
    Entdecken-Liste steht im Blatt immer offen. Unten Konto-Zeile („Anmelden“ bzw. „Mein Konto (Name)“) und E-Mail — sie kleben
    am unteren Rand, auf kleinen Handys scrollt nur die Navigation darüber. Escape, Zurück-Taste
    (eigener Verlaufseintrag), Tipp auf die Abdunklung schließen; ein Link oder Knopf darin schließt erst das Blatt und wirkt danach wie im
    Kopf (Sprungziele, Design-Listen, Design-Code, Angebot, `/uhren`, `/faq`).
  - *Suche:* die Lupe öffnet unter dem Kopf ein Feld über die volle Breite (48 px, 16 px Schrift, „Abbrechen“), Treffer darunter (höchstens
    60 svh, scrollbar); Suchen und Ausführen bleiben bei `ss-suche.js`.
  - *Hero:* erst das Foto über die volle Breite (seit 03.12.2026: 4:3-Ausschnitt um die Vasen, höchstens die halbe Fensterhöhe; Abschnitt
    „Fotos“ von `startseite-szenen.css`; vorher die gezeichnete Szene), dann Eyebrow, H1, Satz, „Jetzt gestalten“ und „Beliebte Designs“
    untereinander, darunter in zwei festen Zeilen „Vasen ab … zzgl. Versand“ (bzw. mit Kundenstimmen die Bewertungszeile) und „Made in
    Germany“ — die erste Zeile steht schon vor dem Laden (22 px), Preis und Sterne rutschen nichts weiter (kein Trennstrich am Zeilenanfang). *USP:* drei gleich breite Spalten, Icon über dem Text. *Fuß:* zwei Spalten (Navigation │ Service,
    Rechtliches │ Social), Zeilen ≥ 44 px, unten Platz für die feste Leiste und die Safe-Area; „Uhren“ und „Coming soon“ teilten sich bei 320 px
    zwei Zeilen statt das Wort zu trennen (seit 05.12.2026 ohne Uhren-Eintrag; die `.ss-bald`-Regeln in `startseite.css` sind ungenutzt); „© 2026 formsam · Preise … · Versandinformationen“ bricht ohne Trennpunkt am Zeilenanfang um
    (Punkt in der Lücke, am Rand abgeschnitten, `.ss-fuss-recht`).
  - *Vertrag für die Bereiche:* `body.ss-menue-offen`, `body.ss-suche-offen`, `body.ss-kopf-weg` (dann `--ss-kopf-oben: 0`), Ereignis
    `ss:kopf` bei jeder Änderung der Kopflage; `--ss-unten-h` = Höhe der gerade sichtbaren festen Leiste unten (setzt der Konfigurator-Teil,
    Vorgabe 0).
- **Schrift:** Jost (SIL OFL) selbst gehostet, `public/fonts/jost-latin.woff2` (Latein, Gewichte 300–500, 24 KB), Lizenz
  `public/fonts/jost-OFL.txt`, Herkunft in `docs/LICENSES.md` — kein Abruf bei Google. Fließtext weiter Inter.
- **Nichts erfunden:** Kundenstimmen (samt Pflichthinweis nach § 5b Abs. 3 UWG), Sterne, Siegel, Presse, Social-Links, Kundenfotos und
  ein beworbener Gutschein-Code erscheinen nur, wenn sie im Admin gepflegt sind — sonst bleibt der Teil ausgeblendet. Kein Newsletter;
  Zahlarten im Fuß nur die angebotenen (Überweisung, PayPal nur aktiv); keine Öffnungszeiten.
- **Daten:** `settings.startseite` (`lib/startseite.js`: Vorgaben, Prüfung, öffentliche Sicht) mit `social`, `kontakt`, `aktion`,
  `bewertungen`, `siegel`, `presse`, `zuhause` (`{ zeigen, kundenfotos }`, `zeigen` Vorgabe `false`), `sets` (`null` = Startbestand „Trio“/„Duo“
  aus kuratierten Entwürfen ohne Label, `[]` = keine). Bestand ohne Feld bekommt beim Start die Vorgaben (alles leer, „Zuhause“ aus). Gespeichert über `POST /api/admin/settings` (`startseite`, jeder enthaltene Teil
  ganz geprüft, 400 mit Meldung; beide Admin-Rollen), Admin → 🏠 Startseite. Öffentlich: `GET /api/startseite` (Social, Kontakt,
  gültiger Code, Kundenstimmen nur mit Hinweis — Anzahl und Schnitt über **alle** Einträge —, Siegel, Presse, Sets mit den öffentlichen
  Feldern ihrer freigegebenen Entwürfe).
- **Woher was kommt** (Abschnitt → Quelle; ohne Daten ausgeblendet):

  | Abschnitt | Quelle | ohne Daten |
  |---|---|---|
  | Aktionsleiste | laufende Aktion (Admin → Aktionen), sonst beworbener Gutschein (Admin → 🏠 Startseite → Gutschein) | neutraler Satz „3D-gedruckt in Deutschland · Lieferung in …“ |
  | Hero-Sterne, Bewertungen, Fuß-Bewertungszeile | Kundenstimmen samt Pflichthinweis (Admin → 🏠 Startseite → Kundenstimmen) | Hero zeigt „Vasen ab … zzgl. Versand“, Abschnitt aus |
  | Kacheln, Hero, Banner, Story | fest (Fotos, KI-Inszenierungen, `public/img/startseite/foto-*`) | — |
  | Konfigurator | `app.js`, Preise/Farben/Lieferzeit aus `/api/pricing`, `/api/colors` (beide schon im Kopf von `index.html` angefordert, `window.__vorab`; Rückfall: eigener Abruf) | — |
  | Beliebte Designs | freigegebene Galerie-Entwürfe (`/api/galerie?sort=beliebt`), Labels aus Admin → Galerie-Entwürfe | Abschnitt aus |
  | Sets | Admin → 🏠 Startseite → Sets (ohne Pflege Trio/Duo aus den formsam-Entwürfen; je eigenem Set Preis: Summe, Set-Rabatt in % oder fester Setpreis) | bei „Keine Sets“ aus; Kachel führt dann zu allen Entwürfen, „Sets“ in Kopf und Fuß (auch auf `/uhren`, `/faq`) entfällt |
  | Siegel/Presse | Admin → 🏠 Startseite → Siegel & Presse (nur „bestätigt“) | aus |
  | Aktionsblock | laufende Aktion und/oder beworbener Code | aus |
  | „Zuhause“ | nur mit Häkchen „Abschnitt auf der Startseite zeigen“ (Admin → 🏠 Startseite → Fotos „bei dir zuhause“, Vorgabe aus); Fotos aus Admin → Produktfotos & Galerie (Kategorie galerie), Häkchen „Kundenfotos“ für die Überschrift | aus (auch ohne Häkchen) |
  | Kontakt, Fuß | Einstellungen (E-Mail, Telefon nur mit Häkchen, Social-Links), Zahlarten (PayPal nur aktiv) | nur E-Mail, keine Social-Spalte |
- **Erreichbar außerhalb der festen Abschnittsfolge:** „So funktioniert es“ und die FAQ auf `/faq` (Entdecken, Fuß „Service“, Suche), alle
  Entwürfe auf `/entwuerfe` („Alle Designs ansehen“, Entdecken „Alle Entwürfe“, Suche, Fuß — die Links mit `data-ss-alle-designs` zeigen seit
  05.12.2026 auf `/vasen`, mit JavaScript fängt `startseite.js` den Klick ab und zeigt alle Entwürfe auf der Startseite; die Kachel „Beliebte
  Designs“ führt seit dem 01.12.2026 wie Kopf und Hero zum Karussell), die Produktseiten `/vasen` (siehe [Produktseiten](#produktseiten-vasen-vasenslug-setsslug)),
  „Mit formsam Geld verdienen“ (nur bei laufendem Programm, nach der Story und im Entdecken-Menü), `/uhren` (nicht verlinkt, noindex), `/lampen` (Lampenschirme gestalten und bestellen — beworben in Kopf, Hero, Abschnitt `#ss-lampen` nach den Kategorie-Kacheln, Fuß und Suche; siehe [Lampenschirme](#lampenschirme-lampen)). Formenwelt und Oberflächen-Story der
  alten Handy-Seite entfallen auf allen Breiten; Formen und Oberflächen wählt man im Konfigurator. Die Druck-Animation des Bildzeichens steht
  groß über der Story („Schicht für Schicht, nur für dich.“, siehe „Feinschliff“, am Handy 96 px): dieselben Keyframes `sm-*` (studio.css) mit eigenen Klassen
  (`.ss-b-druck`, `.ss-b-bereit`/`.ss-b-drucken`, `css/startseite-szenen.css`, Start `ss-bilder.js druckZeichen`) — ohne `.reveal`
  (blendete das ganze Element aus); `.story-mark` gibt es auf der Seite nicht mehr.
- **Zusammenführung der vier Bereiche** (Zweig `redesign`): Navigation und Hero-Knopf führen zum Karussell (`#ss-designs`), die Kachel „Beliebte
  Designs“ seit dem 01.12.2026 ebenso (vorher zu allen Entwürfen; ohne Karussell — keine freigegebenen Entwürfe — dorthin, `ss-bilder.js kacheln`). Die Form-Kacheln des Konfigurators zeigen die gerenderten Mini-Vasen (`data-bilder="an"`).
  Farbige Emoji vor den Texten aus `app.js` (Druck-Ampel, Gravur-Sperre, Aktion, Hinweise) blendet `ss-konfigurator.js` am Desktop aus
  (Designsystem: nur dünne Linien-Icons; die Druck-Ampel trägt dafür einen Statuspunkt). Am Handy hängte `mobile-home.js` den Hinweis
  „Für Trockenblumen“ vor „Sonderwunsch?“ ein — unabhängig davon, ob `studio.js` (seit dem Umbau per `import()`) vor oder nach
  `initMobileShell` läuft (seit der Handy-Fassung übernimmt das `ss-handy-konfigurator.js`). Logos von Siegeln/Presse stehen nicht in der
  Bildauswahl der Galerie-Entwürfe. Service Worker `formsam-v5` (gegenüber dem Stand vor dem Umbau einmal erhöht; seit dem Feinschliff
  `formsam-v6`, seit der Handy-Fassung `formsam-v7`).
- *Verlauf der Desktop-Startseite* — die folgenden Punkte beschreiben den Stand vor der Handy-Fassung; „am Handy unverändert“ heißt dort:
  die damalige alte Handy-Seite.
- **Nacharbeit nach der Prüfung (30.11.2026):**
  - *Sprecherrolle:* Seit 05.12.2026 spricht der Shop als „wir“ (Julian und Chris, beide Gründer): „Du entwirfst, wir drucken.“, Hero,
    Kontakt, Story, FAQ, `/uhren`, `/faq`, Meldungen, Kundenmails, Vorschläge für den Bewertungs-Hinweis (bis dahin „ich“). Die Rechtstexte
    (`lib/legal.js`) bleiben in Julians Ich-Form (Verkäufer Julian Elias Killer); Sätze aus Sicht der Kundschaft bleiben „ich“ („Ich habe die
    AGB gelesen“, „Mein Konto“, „Gib mir Bescheid“). „Unsere Sets“ heißt „Sets“, „Unsere Vasen bei dir
    zuhause“ „formsam bei dir zuhause“. Banner „Mit persönlicher Gravur.“ (die Gravur ist keine Neuheit), FAQ „Ja, gern.“, Countdown
    „endet in 5 Tagen“ (Kurzform „noch 5 Tage“).
  - *Kopf:* ab 1400 px steht die Navigation in der Seitenmitte (`minmax(0, 1fr) auto minmax(0, 1fr)`, die Suche gibt bis 150 px nach);
    darunter mittig zwischen Logo und Suche, unter 1280 px zweizeilig.
  - *Abstände:* zwei Abschnitte auf demselben Grund hintereinander bekommen einen Abstand statt zweier (Konfigurator → Kacheln, Kacheln →
    „Beliebte Designs“, ausgeblendete Abschnitte dazwischen zählen nicht; `:has()`). Sets: Szene 608 px, 64 px Abstand zum Text.
  - *Dialoge* (Warenkorb, Kasse, Konto, Listen, Design-Code, Anfrage, Entwürfe) am Desktop im Designsystem: Jost-Überschriften ohne farbiges
    Emoji, 2 px Radius, Linie statt Schatten, Hauptknöpfe 52 px in Versalien, Felder 48 px mit Rahmen `#cfc7b9`, Preise in Jost
    (`--serif` im Dialog). Am Handy unverändert.
  - *Kontakt:* unter 1200 px zweispaltig (dreispaltig bräche „Individuelles Angebot anfragen“ um).
  - *JSON-LD:* Die häufigen Fragen zeichnet nur noch `/faq` als FAQPage aus (vorher dieselben Fragen auch auf `/`).
- **Nachprüfung (30.11.2026):**
  - *Grenze 701 px:* Neuladen beim Wechsel statt Nachladen des fehlenden Moduls (siehe „Laden“); *Handy quer:* siehe „Niedrige Fenster“.
  - *Sets* unter 1280 px in zwei gleich breiten Spalten (mit der 608-px-Szene blieben dem Text bei 1024 px nur 304 px).
  - *Kopf* 1280–1399 px: 24 px Spaltenabstand und eine Suche ab 150 px — vorher reichte der rechte Block bei 1280 px bis 5 px an den
    Fensterrand, jetzt hält er die 40 px.
  - *Dialoge* auch innen im Designsystem (`startseite.js dialoge()`, `css/startseite.css` „Dialoge“): keine farbigen Emoji in Knöpfen,
    Überschriften, `summary`, Hinweisen, Status und Platzhaltern (auch 🗑/👁 ohne Variantenwähler; 🗑 wird ein Linien-Icon), keine
    Ausrufezeichen („Bestellung eingegangen.“, „Hallo, Erika.“, Knopf „Schließen“ statt „Super!“), alle Ecken 2 px (Bilder ohne), Links und
    Akzent in Tinte, Warnungen im Rot-Braun der Druck-Ampel, Reiter und Anlass-Auswahl wie Chips, Code-Pille als Linie, Umriss-Knöpfe in
    Versalien, Designs einer Liste untereinander, Toast eckig. Texte der Kundschaft (Listen-, Entwurfs- und Anzeigenamen, Beschreibungen,
    alles in „…“) bleiben unverändert. cart.js, auth.js, lists.js & Co. schreiben ihre Texte bei jeder Änderung neu, daher beobachtet ein
    MutationObserver je Dialog. Am Handy (Modul lädt dort nicht) alles wie bisher.
- **Zweite Nachprüfung (30.11.2026):**
  - *Schmale Live-Vorschau* (Handy quer, Tablet, Laptop 1024): Die Szenen-Chips brechen um, statt am Rand angeschnitten zu werden
    (`style.css` blendete sie bis 980 px rechts aus und ließ sie seitlich scrollen, auch wenn alle hineinpassten). Druck-Ampel, Szenenbilder
    und Öffnungs-Warnung stehen darunter und folgen der gemessenen Höhe der Chips (`--ss-k-szenen-h`, ResizeObserver in
    `ss-konfigurator.js szenenHoehe`). Zusammenfassung („Flasche · 15 cm · Rippen · Elfenbein“) und Maße brechen um statt mit „…“ zu enden;
    unter 560 px Bühnenbreite steht die Zusammenfassung in einer eigenen Zeile, Maße und „Vorschau vereinfacht“ teilen sich die nächste.
    Unter 400 px: Bedienelemente 12 px vom Rand, rechts oben eine Spalte für Vollbild und Szenenbilder (als Symbol ▧, Name bleibt). Der
    Bedien-Hinweis auf Tablets steht ohne „☝️“.
  - *Kopfhöhe:* Die klebenden Teile rechneten mit 116 bzw. 124 px Kopf, er ist aber samt Unterkante 111 (701–1023 px) bzw. 115 px
    (1024–1279 px) hoch — darüber lief ein 5-px-Streifen der Schritte durch, Sprungziele lagen 5–9 px tiefer. Jetzt `--ss-kopf-hoehe`
    85/115/111 px und die gemessene Höhe (`--ss-kopf-ist`, ResizeObserver in `startseite.js kopfHoehe`, Ereignis `ss:kopf` für die
    Preisleiste); `--ss-kopf-h` ist nur noch die Höhe der einzeiligen Kopfzeile (84 px).
  - *Dialoge 701–980 px* (Tablet, Handy quer): mittig in ihrer Breite wie ab 981 px statt als Bottom-Sheet des Handys am linken Rand
    (Warenkorb und Kasse standen bei x 0–560), ohne Griff, höchstens Fensterhöhe − 32 px. Die Bedienung im Dialog (16-px-Felder,
    Knöpfe untereinander) bleibt.
  - *Umriss-Knöpfe in Dialogen* 52 px hoch wie die Hauptknöpfe (vorher 44/48 px), das Schließen-Kreuz 52 × 52; Felder neben einem Knopf
    (Gutschein, Listen-Code) wachsen mit. Kleiner bleiben Bedienteile, die im Entwurf keine Knöpfe sind: Reiter und Anlass (Chips, 44/40 px),
    Code-Pille, Mengen-Stepper − / +, Papierkorb im Warenkorb, Textlinks — und der Kaufknopf der flachen Preisleiste in niedrigen
    Fenstern (44 px, siehe „Niedrige Fenster“).
- **Feinschliff (30.11.2026, Wünsche des Inhabers):**
  - *Bildzeichen in der Story:* groß (112–128 px hoch, `clamp(112px, 9vw, 128px)`) in Terrakotta wie das Logo (`#c86f4a`) direkt über
    „Die Vase neu gedacht“ und „Schicht für Schicht, nur für dich.“ — ersetzt die kleine Fassung (40 px, Tinte), es gibt nur dieses eine.
    Druckt einmal von unten nach oben, sobald es zu ≥ 90 % im Bild steht (Druckkopf kleiner und gedämpft: Düse `scale(1.5)`, Glühen 75 %),
    steht danach ruhig; bei reduzierter Bewegung sofort fertig. Die Story wird dadurch nur um die Höhe des Zeichens länger (920 statt 839 px
    bei 1440 px); Szene rechts und Handy-Story unverändert.
  - *Banner „Mit persönlicher Gravur.“:* Die Vase trägt eine echte, lesbare Gravur „Für Mia“ aus dem Konfigurator-Modell (Tropfen ·
    Hammerschlag · Terrakotta · 20 cm, Schrift Modern, geprägt, 12 mm, Höhe 58 %; `banner-gravur.webp` ersetzt `banner-drop.webp`), zur Kamera
    gedreht, Licht steiler von links oben. Die Szene heißt jetzt `role="img"` mit Namen samt Gravur ([docs/startseite-bilder.md](docs/startseite-bilder.md)
    „Banner mit Gravur“).
  - *Trockenblumen und Zweige* kamen seitlich aus Hals und Schulter (der Ansatz lag mitten im Körper, die Halme fächerten schon unterhalb des
    Rands auf). Jetzt kommen sie aus der Öffnung: Ebene hinter der Vase, alle Halme/Äste am Rand gebündelt in der gemessenen lichten Weite,
    darunter in der Vase (bei Voronoi durch die Zellen sichtbar), unter dem Boden abgeschnitten — Hero (Voronoi, Twist) und Kacheln („Vasen
    gestalten“, „Beliebte Designs“), bei jeder Breite (`ss-bilder.js OEFFNUNG`, `dekoLage`; docs „Deko in der Vase“). Neue Zeichnungen
    unter gleichem Namen, daher Service Worker `formsam-v6`.
- **Aufräumen (05.12.2026, Julian: „Alte Daten löschen … sind ja im Git“):** Gelöscht ist nur, was nirgends sichtbar ist — Shop und Admin
  sehen gleich aus. 54 Dateien, ≈ 15,2 MB (alle im Git bis Commit `c122918`): die alte Handy-Startseite samt Formenwelt und Render-Skripten
  (`js/studio.js`, `mobile-home.js`, `mobile-sheet.js`, `mobile-preview.js`, `mobile-patterns.js`, `surface-story.js`, `surface-designs.js`,
  `studio-scene.js`, `editorial-scenes.js`, `css/mobile.css`; 205 KB), 21 unbenutzte Bilder in `img/studio/` (sechs KI-Motive, `real-*`/`scene-*`;
  2,2 MB — alle `*-700.webp` der Admin-Auswahl bleiben), `env/lythwood_room_1k.hdr` und `vendor/TextGeometry.js` (1,5 MB; `app.js` lädt
  TextGeometry nicht mehr), 21 alte Screenshots in `docs/` (11,3 MB). Tote CSS-Regeln der entfernten Abschnitte: die Startseite lädt ≈ 43 KB
  weniger CSS (`studio.css` 42 → 12 KB); toter Code `body.konf-aktiv`, `buildModelOnce`, `.m-faq-stl`, `.announcement`, Dialog `#scene-lightbox`.
  Service Worker bleibt `formsam-v7` (nur gelöscht, nichts unter gleichem Namen getauscht). Die 20 PNG-Originale der KI-Bilder (nie im
  Git, 38 MB) lagen öffentlich abrufbar in `public/img/studio/` und sind auf dem Testserver nach `/root/formsam-originale/img-studio/`
  verschoben (Julian: „Ja in Ordner verschieben“; Prod hatte keine). Nicht angerührt: der Dunkelmodus-Rest und ungenutzte Bausteine in `startseite.css` (Fragen an Julian).
- **SEO-/UX-Audit (05.12.2026, Julian: „alles einbauen, was nicht elementar das Frontend verändert“):** Umgesetzt ist, was ein externes
  SEO-/UX-Audit gefunden hat und ohne neue Gestaltung geht — Aussehen der Startseite, Preise und Höhen bleiben. Warum: Suchmaschinen und
  Sprachmodelle sahen eine Seite mit zwei H1, vielen Kommentaren, ohne Preise im HTML und ohne eigene Seite je Vase; dazu Angaben, die nicht
  stimmten („ich“, obwohl Julian und Chris gemeinsam gründen, „Uhren – Coming soon“, ein nur vorgelesener 30-Tage-Preis).
  - *Aufräumen & Auslieferung:* Die ausgeblendeten Alt-Abschnitte der Startseite sind aus `index.html` entfernt (eine H1, ≈ 435 DOM-Knoten
    und 19 KB HTML weniger; am Desktop kein `/api/gallery`-Abruf und kein Showcase-Foto mehr), `app.js` ohne den toten Füllcode. Der Server
    liefert die Startseite ohne HTML-Kommentare und mit den Kerninfos schon im HTML (Hero „Vasen ab …“, Preis des Konfigurators, Lieferzeit,
    Kontakt, Steuer, PayPal, Download-Schalter), JSON-LD als OnlineStore (founder, contactPoint, sameAs, areaServed), Sitemap ohne `/entwuerfe`, neu `/llms.txt`.
    Siehe [Aufräumen und Auslieferung](#startseite-aufräumen-und-auslieferung-audit-05122026).
  - *Gemeinsamer Preisstand im Server* (reiner Umbau): `preisRegelStand()`, `oeffentlicheFarben()` und `vaseDaten(e)` setzen `pricing.js` im
    Server auf den Stand von `/api/pricing` und `/api/colors` — Grundlage für Preise in Seiten, die der Server schreibt. Golden-Test: Bezugspreis
    an der Bestellung und `/api/colors` bytegleich wie vorher (siehe Features „Preise in Seiten, die der Server schreibt“).
  - *Produktseiten* `/vasen`, `/vasen/<slug>`, `/sets/<slug>`: eine Seite je formsam-Entwurf und Set (Preis wie die Kasse, sichtbarer
    30-Tage-Satz bei Aktionen, Maße aus dem 3D-Modell, Hersteller, Product/Offer), Adressen in `data/vasen-adressen.json`. Sitemap und
    `/llms.txt` listen sie; „Beliebte Designs“ im Kopf von `/faq` und `/uhren` und die „Alle Designs“-Links der Startseite zeigen auf `/vasen`
    (mit JavaScript bleibt man auf der Startseite). Siehe [Produktseiten](#produktseiten-vasen-vasenslug-setsslug).
  - *Ehrliche Karten & Konfigurator:* Karten „Beliebte Designs“ zeigen bei einer Aktion sichtbar „Niedrigster Preis der letzten 30 Tage: …“
    (vorher nur für Screenreader; die Karten sind dann 19 px, am Handy 35 px höher); das Karussell zeigt vorn nur bestellbare Farben (Prod: Drop
    Staubblau → Drop Matte White, Column Senf → Column Matte Black), als `div` statt `ul`/`li`; Herzen ohne „0“, Galerie-Preis ohne „ab“,
    `/#sets` springt zum Abschnitt. Konfigurator: „inkl. … Größenaufschlag (höher als 15 cm | breiter als 100 % | höher und breiter – mehr
    Material)“ statt „XL-Format“, Hinweis unter dem Breite-Regler, Form-Kacheln mit dem sichtbaren Text im Namen, „Inspiration“ nur mit
    bestellbaren Farben. Laden: `/api/pricing` und `/api/colors` fordert schon der Kopf an (`window.__vorab`), die Holz-Textur kommt erst mit
    der ersten Holz-Szene. Kachel-Höhen und Klickverhalten bleiben (die gewählte Kachel zeigt die aktuelle Höhe, die übrigen die ihres Klicks).
  - *Wir-Form, Navigation, Schrift:* Shop-Texte, `content.json` (Schritte, FAQ, Hinweise), Produkthinweise auf neuen Rechnungen, `/uhren`,
    `/faq`, Meldungen und alle Kundenmails sprechen als „wir“ (Julian und Chris, beide Gründer); die Rechtstexte aus `lib/legal.js` bleiben in
    Julians Ich-Form, beide Adressen bleiben (julian@ im Impressum, hallo@ als Antwortadresse). „Uhren – Coming soon“ ist aus Kopf, Menü-Blatt,
    Fuß, Seitenkopf und Suche entfernt (`/uhren` bleibt erreichbar, noindex), „Alle Entwürfe“ statt „Entwürfe der Community“ (Menü, Suche und
    die Überzeile der Ansicht „Alle Designs“, CSS-`content`). Die Hero-Unterzeile („Wir drucken deine Vase …“) ist 490 statt 460 px breit, damit
    sie ab 1024 px zweizeilig bleibt (sonst 3 Zeilen und bei 1024 px ein 27 px höherer Hero). Admin → Aktionen
    warnt bei „Neukunden“, „Vorrat“ oder „nur heute“ — der Shop selbst behauptet so etwas nie. `#ss-leiste` und `#aktion-bar` sind benannte
    Regionen, das Hero-Foto hat einen Alternativtext; die Startseite lädt Fraunces nicht mehr (Preise und Aktionsleiste in Jost).
  - Tests: alle 32 `tools/test-*.mjs` grün (neu `node tools/test-produktseiten.mjs`; erweitert u. a. test-startseite, -startseite-designs,
    -kasse, -admin, -referenzpreis, -startseite-konfigurator); im Browser geprüft bei 390 und 1440 px.
  - **Offen (braucht Julian):**
    - *Prod-Daten:* Erledigt auf Prod am 05.12.2026 um 22:58 (Julian: „Du änderst es auf prod“): Die Aktion „Exklusiv für Neukunden“ heißt
      „Adventsaktion“, der Hinweis „nur solange der Vorrat reicht“ ist leer — Rabatt, Zeitraum und Mengenrabatt unverändert, `rev` + 1
      (Rückweg: Dienst stoppen, `data/settings.json.vor-advent-20261205` zurückkopieren). Die Prod-Einstellungen enthalten keine eigenen
      Texte in Ich-Form (kein eigener Wartungstext, keine Mail-Signatur; durchgesehen am 05.12.2026). Noch offen — Pinterest: statt des Kurzlinks `https://pin.it/…` die volle Profiladresse eintragen
      (Admin → Startseite → Social), sonst bleibt `sameAs` leer. Drop Matte White (QNM5KDU3) und Column Matte Black (PWD3CTJG) müssen
      freigegeben bleiben, damit sie im Karussell vorn stehen.
    - *Entscheidungen:* Drop Staubblau und Column Senf (nur auf Anfrage) behalten, zurückziehen oder bestellbar machen? Flasche-Kachel 15 statt
      18 cm bzw. Start mit 18 cm, damit die Beschriftung nach einem Formwechsel nicht von 15 auf 18 cm springt (ändert, was ein Klick bzw. der
      Start setzt)? Produktseiten ausrollen: Umfang (nur formsam-Entwürfe) und Adressschema bestätigen (Farbnamen wie „Matte White“ vorher
      vereinheitlichen?), längere Beschreibungen je Entwurf liefern. Rechtstexte „ich“, Shop „wir“ — vereinheitlichen? Dazu der Satz
      `EMAIL_LOKAL_FEHLER` („… erreichen unsere E-Mails nicht zuverlässig“, Registrierung und Kasse), der auch im Widerrufsformular aus
      `lib/legal.js` steckt. `hasMerchantReturnPolicy` im JSON-LD erst nach der Widerrufsfrage (AGB § 10).
    - *Bewusst nicht in diesem Schritt:* WebGL erst bei Bedarf (G10), Auslieferungsweg und Service-Worker-Caching (G11), Skripte nach dem
      ersten Bild (C7), weitere Zahlarten, neue Fotos, Kundenstimmen sammeln, Satz zu Transportschäden (S9), Preis- oder Höhenänderungen,
      Search Console/Bing, ein Link „ganzes Set in den Warenkorb“ für die Set-Seiten.
- **Größenvergleich (05.12.2026, Julian: „Es reicht ein Front Bild in dem die Person einfach als Skizze die Silhouette der aktuellen Vase in
  der Handfläche stehen hat“):** Auf der Bühne steht hinter den Szenen ein Chip „Größe“ (Titel „Größenvergleich: …“). Er zeigt statt der
  3D-Ansicht eine ruhige Bleistift-Skizze in 2D: eine 1,70 m große Person (Vorderansicht, gesichtslos, T-Shirt und Hose) hält die aktuelle Vase
  maßstäblich auf der flachen Hand, mit Maßlinien „1,70 m“ und „15 cm“, darunter „Ø 9,2 cm“. Die Silhouette ist die echte Außenhülle des
  Modells auf der Bühne, die Skizze folgt live jeder Änderung von Höhe, Form, Muster und Farbe. 2D statt 3D, weil das einfacher ist: eine
  reine Funktion ohne WebGL und ohne Modell der Person (ein kleines Modul, ≈ 13 KB gepackt, lädt mit dem Konfigurator). Entwurf aus drei
  Prototypen (gewählt: Bleistift-Skizze, verbessert um feste Bildfläche, gleich dicke Striche, Öffnung als Ellipse, Kontrast, schmalere
  Schultern, schlankere Hand). Details unter [Desktop-Startseite: Konfigurator](#desktop-startseite-konfigurator) „Größenvergleich“; Test
  `node tools/test-groessenvergleich.mjs`.
- **Bestellung ohne Druckdatei-Upload (04.12.2026, Julian: „Ich hab Angst, dass so Schadsoftware zu mir gelangen kann“):** Die Kasse
  schickt nur noch die Gestaltung; die STL/3MF erzeugt der Admin per „⬇ STL erzeugen“ im eigenen Browser aus der geprüften Konfiguration
  (siehe [Druckdateien](#druckdateien-ohne-upload-seit-04122026)). Datenschutzerklärung angepasst (Stand 4. Dezember 2026).
- **Set-Fotos (04.12.2026 abends, Julian: „bei Duo und Trio einbauen“, gewählt „Sets an Fotos anpassen“):** Trio und Duo zeigen Julians
  Fotos `foto-set-trio` (Column Schwarz, Freiform Lavendel, Orbit Weiß) bzw. `foto-set-duo` (Fjordwelle Salbei, Drop Weiß) — groß links
  und als Mini in der Set-Zeile, mit „KI-Inszenierung“ und „Oberfläche und Details können abweichen … Pflanzen und Deko gehören nicht zum
  Set.“ (die Column auf dem Foto hat wellige Rippen, der Entwurf gerade). Damit Foto und Inhalt
  übereinstimmen, sind die Sets auf Prod eigene Sets aus genau diesen Vasen (Column Schwarz, Orbit Weiß, Drop Weiß als neue formsam-Entwürfe
  mit Galerie-Bildern aus den Fotos). Ein Foto erscheint nur für ein Set aus genau seinen Vasen (`js/ss-bilder.js SET_FOTOS`).
- **Banner-Foto (04.12.2026, Julians zweites Bilderpaket — „passend einbauen“):** Banner „Mit persönlicher Gravur.“ zeigt
  `foto-geschenk-*` (weiße Vase mit Gravur „Für Mama“ in der Geschenkbox) rechts in halber Breite statt des Renders `banner-gravur`; die
  Packshot- und Detailbilder des Pakets haben keinen passenden Platz (Begründung in `docs/startseite-bilder.md`).
- **Fotos (03.12.2026, Julians Bilder — „so clean bleibt“):** Hero, Kategorie-Kacheln und Story zeigen KI-Inszenierungen der Entwürfe
  statt der gezeichneten Szenen — Kacheln wie in Julians Vorher/Nachher-Vorstellung, jedes Foto sichtbar „KI-Inszenierung“. Damit entfallen
  die Hero-/Kachel-/Story-Szenen samt Pampasgras/Zweigen und Deko-Lage aus dem Feinschliff vom 30.11. (Banner, Sets und Designkarten bleiben
  Renders). Das sechste Bild (`alltag-2`, Abendstimmung) ist nicht eingebaut. Hero bis 860 px als Foto-Band über dem Text, unter den Kacheln
  der Hinweis „Oberfläche und Details können abweichen“. **Offen:** mit welchem KI-Generator und unter welchen Nutzungsbedingungen die Fotos
  entstanden sind (für `docs/LICENSES.md`). Details: [docs/startseite-bilder.md](docs/startseite-bilder.md).
- Test: `node tools/test-startseite.mjs` (Regeln, Gerüst samt Ladeweg und Handy-Gerüst, statisches Hero-Foto, Kontraste, Instanz mit
  Admin-Speichern, Nacharbeit der Prüfung); dazu je Bereich `tools/test-startseite-{bilder,konfigurator,designs,vertrauen}.mjs` (siehe die
  Unterabschnitte).

### Startseite am Handy: Konfigurator und Dialoge

Team a (Plan `tmp-tests/redesign/handy-plan.md`, 4.1, 4.2, 6.2 und „Änderungen nach Planprüfung“): Der Konfigurator steht am Handy
(bis 700 px, hoch **und** quer — Planprüfung E3) im neuen Design und behält die bewährte Handy-Bedienung. Gestaltung im Block
`@media (max-width: 700px)` am Ende von `css/startseite-konfigurator.css` bzw. `css/startseite-dialoge.css`, Bedienung aus `app.js`/`mobile.js`
(unverändert) und dem neuen Modul `js/ss-handy-konfigurator.js` (lädt `ss-konfigurator.js init` per `import()` nur, wenn die Seite bis
700 px breit geladen wurde; `body.ss-ka`). Ab 701 px ändert sich nichts.

- **Bühne:** randlos über die volle Breite, so hoch wie bisher (`--stage-h-full`, angedockt `--stage-h-stuck` = 270 px bei 390 × 844;
  quer die kleineren Werte aus `style.css`), Wand-Szene des Desktops hinter der transparenten 3D-Fläche, Tischkante bei 28 % (dort steht der
  Fuß bei der Handy-Kamera von `app.js IS_PHONE`). Links oben die Druck-Ampel (Statuspunkt, Kurzform „Druckbar“), darunter die
  Öffnungs-Warnung; rechts oben eine Spalte Symbol-Knöpfe mit Linien-Icons — Vollbild, Inspiration (Zufallsdesign), Szenenbilder — je
  40 px sichtbar, 44 px Treffer (flache Bühne unter 200 px: nebeneinander). Unten die Szenen-Chips in **einer** wischbaren Zeile (36 px,
  Treffer 44 px, Rand-Verlauf), darunter der unsichtbare Schutzstreifen gegen Fehl-Drehen; im vollen Zustand darüber die Infozeile
  „Flasche · 15 cm · Rippen · Elfenbein“ mit Maßen und „Vorschau vereinfacht“ (die Handy-Vorschau rechnet immer gröber). Dort unten steht
  immer nur eines: Infozeile, Dreh-Hinweis, „Vorschau wird berechnet …“ oder Toast; angedockt und in Bühnen unter 300 px (320 × 568, quer)
  ohne Infozeile. Im vollen Zustand reicht die 3D-Fläche 11 % über die Bühne hinaus (oben nur Wand), damit die Vase über der Infozeile steht.
  Ladebalken, Dreh-Hinweis (zeigt sich, wenn die Bühne ≥ 0,9 s zu ≥ 60 % im Bild steht, 4 s, weg beim ersten Berühren) und Toast wie
  bisher, ohne Emoji. Name der 3D-Fläche je Eingabeart („mit einem Finger drehen, mit zwei Fingern zoomen“). Links und rechts liegt je ein
  unsichtbarer Randstreifen von 24 px über der 3D-Fläche (`.ss-ka-rand`, `touch-action: pan-y`, unter Druck-Ampel und Knöpfen, im Vollbild
  aus): Dort scrollt ein senkrechter Wisch die Seite wie früher der Rand neben der Bühne (31 px auf `main`), gedreht wird in der Mitte.
- **Kopf und Andocken:** Bühne und Reiter kleben unter dem Kopf (`--ss-ka-oben` = gemessene Kopfhöhe). Angedockt (`body.konf-stuck`,
  `mobile.js` mit Hysterese) gleitet der Kopf weg (`body.ss-kopf-weg`, Gerüst) und Bühne und Reiter gleiten im selben Takt mit
  (`transform`, 200 ms) — kein Streifen zwischen Kopf, Bühne und Reiter; das Panel bekommt die eingesparte Bühnenhöhe als Rand, der Inhalt
  springt nicht. Am Ende des Konfigurators rollen Bühne und Reiter gemeinsam aus (`--ss-ka-reiter-h`, gemessen).
- **Reiter 01–04** (`#mtabs`, `mobile.js`): wieder sichtbar, weiß, gleich breit, Nummer Jost 11 px über dem Namen (Inter 13 px), aktiv Tinte
  mit 2-px-Unterstrich, 52 px hoch (quer einzeilig, 44 px); nur der aktive Schritt ist sichtbar und gleitet herein. Wischen und Haptik wie
  bisher. Inhalte wie am Desktop samt „Mehr Optionen“: 01 Form-Kacheln 3 × 2, 02 Pills 44 px, 03 Gravurfeld 52 px mit 16 px Schrift (immer
  offen, der Haken folgt dem Text), 04 Farbkreise 40 px mit Namen (5 je Zeile bei 390, 4 bei 320 px; Namen trennen statt „…“), darunter die
  Lieferzeit der Farbe; Stil-Chips (Name mittig im 44-px-Chip) und Verlauf ohne Emoji. Am Ende jedes Reiters „Weiter: Oberfläche →“ … (Umriss, 52 px), im letzten
  „Fertig · In den Warenkorb“ bzw. „Fertig · Farbe anfragen“ (gefüllt). „Weiter“ landet immer 12 px unter den angedockten Reitern
  (`reiterAngedocktUnten`: Safe-Area + `--stage-h-stuck` + Reiterhöhe — der Zielwert, nicht die laufende Lage), aus vollem wie aus
  angedocktem Zustand gleich. Vor dem Schritt (seit 01.12.2026, Julian: am Panel-Ende wirkte es „verloren“): „↺ Zurücksetzen“ rechtsbündig
  direkt unter den Reitern (`mobile.js` `.m-reset-row`, Textknopf, Treffer 44 px, die Zeile nimmt sichtbar ≈ 20 px) — wie am Desktop über
  dem Schritt und beim Öffnen jedes Reiters zu sehen —, darunter der Entwurf-Hinweis („Rückgängig“ direkt beim Zurücksetzen). Bewusst kein
  Symbol auf der Bühne: „↺“ neben Vollbild und Szenenbildern läse sich wie „Ansicht zurücksetzen“ und verwürfe das Design aus Versehen; die
  Infozeile auf der Bühne ist angedockt aus. Ab 701 px (Tablet, Desktop) bleibt es im Panel-Kopf neben Inspiration und Design-Code. Nach dem
  Schritt: Hinweis-Kapsel „Für Trockenblumen · i. d. R. wasserfest — Details“ (aufklappbar, Volltext), „Sonderwunsch? … individuelles
  Angebot“, „Lieber etwas Fertiges? … Entwürfe“. Preisblock und `#cta-mini` sind am Handy aus.
- **Preisleiste `#mobile-bar`:** weiß, Linie oben, eckig, Safe-Area; links Preis (Jost 22 px, bei Aktion mit Streichpreis und darüber dem
  Hinweis zum niedrigsten Preis der letzten 30 Tage), „pro Stück“ bzw. Aufpreise/Aktion, „zzgl. Versand“ (Link, Treffer 44 px); rechts
  Design-Code und Download als Linien-Icons (Download nur, wenn erlaubt — unter 360 px als Textlink im Reiter Farbe), „In den Warenkorb“
  (Tinte, 48 px, Jost Versalien). Nichts wird mit „…“ gekürzt; quer steht der Preisblock in einer Zeile. Unterhalb des Konfigurators fährt
  sie aus (`body.m-konf-out`).
- **Gestalten-Leiste** `#ss-gestalten-leiste` (Nachfolger der klebenden Pille): unten fest, weiß, „Vasen ab … zzgl. Versand“ (gespiegelt aus
  der Preiszeile des Hero, `pricing.js abPreis`) und „Jetzt gestalten“ mit Pfeil ↓/↑ (je nachdem, ob der Konfigurator darunter oder
  darüber liegt). Erscheint, sobald der Hero-Knopf aus dem Bild ist; weg im Konfigurator (dort die Preisleiste — erst nach deren
  Ausfahrt), solange „Jetzt gestalten“ des Gravur-Banners im Bild ist (nicht zweimal dieselbe Aufforderung), bei offenem Dialog, Menü oder
  Suche, im Vollbild und über dem Fuß. `--ss-unten-h` am `body` = Höhe der sichtbaren Leiste
  unten (der Fuß lässt Platz), dazu `scroll-padding-bottom` am `<html>`.
- **Vollbild** wie bisher (eigener Verlaufseintrag, Escape und Zurück-Taste schließen): Wand-Szene als Grund, Knöpfe weiß/eckig rechts oben,
  Szenen-Chips unten, Safe-Areas.
- **Ankunft auf der Bühne:** `#gestalten` (Hero, Kacheln, Menü, Suche, Gestalten-Leiste) und `#konfigurator` (Galerie „Anpassen“, Listen,
  Design-Code) tragen einen negativen `scroll-margin-top` — die Bühne steht danach genau unter dem Kopf, nicht die Überschrift. Der Banner
  „Mit persönlicher Gravur“ öffnet den Reiter Gravur und landet ebenso; am Touchgerät hebt danach ein kurzer Ring das Gravurfeld hervor
  (kein Fokus, siehe „Banner“ unten), mit Tastatur bekommt es den Fokus. Ein eingetippter Design-Code (Menü-Blatt,
  Warenkorb, Preisleiste; `designcode.js` meldet `ovju:code-geladen`) landet ebenso auf der Bühne, wenn der Konfigurator nicht im Bild ist —
  sonst bleibt die Seite stehen. Nach einer Übergabe wird die Landung einmal nachgeführt; der federnde Puls entfällt.
- **Dialoge** (Warenkorb, Kasse, Bestätigung, Konto, Listen, Design-Code, Anfrage, Entwurf, Einreichen, Szenenbilder) als Bottom-Sheets:
  volle Breite, höchstens 92dvh, oben 2 px Radius, Griff 36 × 4 px, Kopf mit Titel (Jost 300 24 px) und Schließen 44 × 44 — der Kopf bleibt
  beim Scrollen oben, der Inhalt scrollt —, Hauptknöpfe 52 px über die ganze Breite (Knopfzeilen untereinander, Hauptknopf oben), Felder
  48 px mit 16 px Schrift, Beschriftungen Inter 13/500, Ziele ≥ 44 px (Mengen-Stepper, Papierkorb, Code-Pille, Anlass-Chips, Textlinks).
  Die Kasse bleibt eine Seite im Blatt: Zusammenfassung und „Zahlungspflichtig bestellen“ stehen unmittelbar untereinander am Ende. Im
  Warenkorb klebt „Zur Kasse“ unten im Blatt, solange der Inhalt darüber scrollt (weißer Rand ringsum; gesperrt klebt er nicht). Hinter
  einem offenen Blatt scrollt die Seite nicht mit (Sperre an `<html>`, `html:has(> body.ss dialog[open]:modal)`).
  Szenenbilder hatten oben kein Schließen (nur „Fertig“ unten) — am Handy setzt das Modul den Kopf wie bei den anderen Blättern
  (`fotoKopf`, löst „Fertig“ aus).
  Texte ohne Emoji und Ausrufezeichen (`startseite.js dialoge()`), Toast eckig in Tinte (im Konfigurator über den Szenen-Chips, sonst
  über der Leiste unten). Funktionen unverändert.
- **Leistung:** keine zweite WebGL-Szene, keine Messung im Scroll-Takt außer den vorhandenen (rAF-gebündelt), Icons als Masken bzw. Inline-SVG
  (kein Bildabruf), keine `backdrop-filter` mehr auf der Bühne; das Modul lädt nur am Handy. Gemessen gegen `main` (alte Handy-Seite, 390 × 844,
  Chrome mit Software-Grafik): Live-Bühne mit Auto-Drehung 4–5 statt 1,5–1,8 Bilder/s (die 3D-Fläche ist randlos größer: 780 × 786 statt
  656 × 708 Pixel), Rechenzeit bis zum fertigen Modell bei Form-, Oberflächen-, Farb- und Gravurwechsel gleich (Worker), „Weiter“ ×3 gleich,
  Landung auf der Bühne mit einem Sprung wie bisher. Belege `tmp-tests/fix/hp-a/`.
- Test: `node tools/test-startseite-konfigurator.mjs` (Abschnitt „Handy“: Block, Reiter, Vertrag mit dem Kopf, Ziele, Leisten, Dialoge) und
  `node tools/test-konfigurator.mjs` (die früheren Prüfungen von `mobile-home.js` gleichwertig am neuen Modul).

### Startseite am Handy: Abschnitte

Die Abschnitte nach dem Konfigurator am Handy (bis 700 px, hoch und quer): dieselben Inhalte, Texte, Bilder und Regeln wie am Desktop, in
einer Spalte und linksbündig, Wischreihen nur in eigenen Behältern (die Seite scrollt nie waagerecht), Ziele ≥ 44 px. Jede Datei hat dafür
einen Block `@media (max-width: 700px)` am Ende („Handy (bis 700 px) — Team b“, in `startseite-designs.css` dazu `(max-width: 359px)`); ab
701 px gilt nichts davon — der Desktop ist pixelgleich (Abnahme gegen `main` bei 1440×900, 1280×800, 1024×768, 768×1024, 844×390).

| Abschnitt | Am Handy | Wo |
|---|---|---|
| Kategorie-Kacheln | Wischreihe (`.ss-wischreihe` des Gerüsts am `<ul>`), Kachel 78 % breit (höchstens 300 px), 4:5, 12 px Abstand, Eyebrow, Titel Jost 300 24 px, Pfeil-Link; die nächste Kachel lugt hervor. Fotos wie am Desktop (KI-Inszenierung, gekennzeichnet oben rechts) | `startseite-szenen.css`, `index.html` |
| Beliebte Designs | ohne Pfeil-Knöpfe — Wischen; die Tastatur blättert weiter über die fokussierbare Spur (←/→, Pos1/Ende). Spur randlos bis an den Bildschirmrand (Rand nach der letzten Karte über `::after`), Karte 72 % (≈ 252 px bei 390, mindestens 230), Bild 4:5, Herz 44 × 44, Name Jost 18 und „Versand“ mit 44-px-Treffer (Innenabstand mit negativem Rand, die Zeile bleibt; der Name liegt über der Zeile „formsam-Entwurf“, sonst blieben 38 px), Preis mit „zzgl. Versand“, Farbpunkt +N; Platz für die Karten, solange sie laden; „Alle Designs ansehen“ über die volle Breite | `startseite-designs.css` |
| Alle Entwürfe (`#entwuerfe`) | nur nach „Alle Designs ansehen“, `/entwuerfe`, `?entwurf=`, `?von=` (wie am Desktop); zwei Spalten (unter 360 px eine) statt der früheren Wischreihe aus `style.css` (auch `display` überstimmt), eingeklappt zuerst vier Karten (unter 360 px zwei), darunter die nächste Reihe angeschnitten und „Alle n Entwürfe zeigen“ über die volle Breite (siehe „Entwürfe zum Nachbestellen“), Sortierung als Chips (44 px), Herz/Teilen sichtbar wie am Desktop (36 px) mit 44-px-Treffer, „In den Warenkorb“/„Anpassen“ untereinander. `galerie.js` setzt `.ew-phone` nicht mehr (hatte keine Regeln) | `startseite-designs.css`, `galerie.js` |
| Sets | Szene (bzw. Collage) oben 4:3, klebt nicht mit; Vorteile als Liste; Set-Zeilen: Mini 72 px links, daneben Label (nur wenn gesetzt), Name Jost 18, Beschreibung mit „· 2 Vasen“ (geschützte Leerzeichen: bricht nur als Ganzes um), echter Preis (`pricing.js linePrice`; mit Setpreis daneben „einzeln zusammen …“), „Set ansehen“ (44 px, klappt die Teile auf); „Set in den Warenkorb“ 52 px über die volle Breite, bei einer Farbe „auf Anfrage“ „Farbe anfragen“ → Anfrageformular | `startseite-designs.css` |
| Bewertungen (nur mit Daten) | Kopf links, Karten 85 % als Wischreihe (`ss-wischreihe` am `<ul>`), lange Zitate mit „Weiterlesen“, darunter Schnitt, Anzahl, „Alle Bewertungen ansehen“ (ab fünf) und der Pflichthinweis sichtbar | `startseite-vertrauen.css`, `ss-vertrauen.js` |
| Siegel/Presse (nur mit Daten) | je Gruppe zwei Spalten, die Kachel führt zum Nachweis (neues Fenster) | `startseite-vertrauen.css` |
| Banner „Mit persönlicher Gravur.“ | oben Eyebrow, Überschrift, Satz und weißer Knopf über die volle Breite auf der dunklen Fläche; darunter das Foto (Vase mit Gravur „Für Mama“ in der Geschenkbox, KI-Inszenierung) in 4:3. Der Knopf springt zum Konfigurator, öffnet den Reiter 03 Gravur und setzt den Fokus ins Feld, sobald es sichtbar ist (`ss-bilder.js bannerGravur`, bis 1,5 s) | `startseite-szenen.css`, `ss-bilder.js` |
| Story | Bildzeichen 96 px in Terrakotta, druckt einmal bei ≥ 90 % Sichtbarkeit oberhalb der Gestalten-Leiste (unten mindestens 96 px frei statt 10 %; bei reduzierter Bewegung steht es ruhig da); Eyebrow, Überschrift, Text, drei Fakten, Julian und Chris · Gründer (nebeneinander, bei Platzmangel untereinander), Tags, „Mehr über formsam“ (44 px); danach die Szene 4:5, höchstens 420 px hoch | `startseite-szenen.css` |
| Geld verdienen (nur bei laufendem Programm) | eine Spalte, Schritte untereinander (überstimmt `#geld-steps` aus `style.css`), Links mit 44-px-Treffer | `startseite-designs.css` |
| Aktionsblock (nur mit Aktion/Code) | mittig, Knopf über die volle Breite, Bedingungen darunter; Name der Aktion ohne Ausrufezeichen | `startseite-vertrauen.css`, `ss-vertrauen.js` |
| Zuhause (nur eingeschaltet und mit Fotos) | Mosaik: erstes Foto 4:3 über die volle Breite, darunter Quadrate zu zweit, ein übrig gebliebenes 2:1; lazy, mit `srcset`/`sizes`, sobald es die Handy-Fassung gibt (siehe unten); Instagram nur mit Link | `startseite-vertrauen.css`, `ss-vertrauen.js` |
| Kontakt | eine Spalte: formsam und E-Mail (Telefon/Erreichbarkeit nur mit Daten), „Etwas Eigenes im Sinn?“ mit „Individuelles Angebot anfragen“ über die volle Breite, Datenschutz-Satz, drei Vorteile | `startseite-vertrauen.css` |

- **Aktionsleiste mit Aktion oder Code** (`ss-vertrauen.js leiste`, am Handy `leisteHandy`): Kurzform wie früher am Handy — „Black Week ·
  −15 % auf alles · noch 2 Tage 3 Std · Details“: Name ohne Ausrufezeichen (entfällt, wenn er nur den Geltungsbereich wiederholt),
  Kurz-Countdown (`data-kurz`, `aktion.js` frischt ihn auf), „Details“ → Aktionsblock (Treffer 44 px). **Eine Zeile** (36 px wie die
  neutrale Leiste im HTML — die Aktion kommt erst nach dem Laden, eine zweite Zeile schob den Hero um 10 px, CLS bis 0,23): Braucht die Leiste
  mehr, fallen zuerst der Name, dann der Countdown weg (bei einem Code: Gültigkeit, dann Mindestbestellwert); „−15 %“ bleibt immer mit seinem
  Geltungsbereich. Gemessen wird mit dem längsten Countdown („noch 00 Tage 00 Std“, damit das Herunterzählen nicht nachträglich umbricht) und
  nach dem Laden der Schrift noch einmal. Passt selbst das Angebot allein nicht (sehr langer Geltungsbereich), wird enger gesetzt
  (`.ss-t-eng`), notfalls ausnahmsweise zweizeilig, ein Trennpunkt am Zeilenrand dann unsichtbar. Gemessen: 320/360 „−15 % auf alles ·
  Details“, 390/430 dazu der Countdown. Am Desktop bleibt die lange Fassung unverändert; die Fassung wird beim
  Laden gewählt (über 701 px hinweg lädt die Seite neu).
- **Bewertungszeile im Fuß** (Spalte „Social“ bzw. „Bewertungen“): Sterne und „4,6 von 5 Sternen aus 5 Bewertungen“ als Link mit 44-px-Treffer.
- **FAQ:** Die Frage der früheren Handy-Seite „Bekomme ich eine Vase oder eine Datei?“ steht jetzt in `content.json` (nach „Was ist, wenn mir
  meine Vase nicht gefällt …“) und damit auf `/faq` und in der Suche. Der Satz zum STL-Download steht in `<span data-stl-download>`:
  `lib/seiten.js faqHtml` lässt ihn weg, wenn der Druckdatei-Download abgeschaltet ist (`server.js` übergibt `stlDownload`), auch im
  JSON-LD; die Suche (`ss-suche.js`) ebenso.
- **Handy-Fassung der „Zuhause“-Fotos** (Planprüfung E11): Beim Hochladen eines Fotos der Kategorie galerie verkleinert der Admin es im Browser
  auf 700 px Breite (WebP, Qualität 0,82) und legt es als `<Name>-700.webp` daneben (`PUT /api/admin/gallery/<name>/klein`: nur Admin, nur
  WebP bis 2 MB, nur für ein vorhandenes galerie-Foto) — der Server kommt ohne Bildbibliothek aus. Ältere Fotos holt der Admin einmal je
  Sitzung im Hintergrund nach. `/api/gallery` meldet sie als `klein` (nicht als eigenes Foto), Löschen nimmt sie mit. Als Handy-Fassung gilt
  eine Datei nur, wenn es das Original dazu gibt (`server.js galerieKleine`: gleicher Name ohne „-700.webp“ als .jpg/.jpeg/.png/.webp) — ein
  hochgeladenes Foto „wohnzimmer-700.webp“ (galerie oder vase) bleibt ein eigenes Foto mit eigener Handy-Fassung, statt aus Admin, „Zuhause“
  und Produktfotos zu verschwinden. Die Startseite lädt
  sie am Handy über `srcset`/`sizes` (≈ 50 statt ≈ 200 kB je Foto); ab 701 px sagt `sizes` 1200 px, der Desktop lädt also wie bisher das
  Original. Ohne Handy-Fassung (Browser ohne WebP-Ausgabe) bleibt es beim Original.
- `/faq`, `/uhren` und die Rechtsseiten bei 320 und 390 px gegen `main` geprüft: `/faq` und `/uhren` laufen nicht über (`lib/seiten.js`
  unverändert bis auf den Platzhalter); `/datenschutz`, `/agb` und `/mitmachen` sind bei 320 px breiter als das Fenster (350/356/375 px) —
  genauso auf `main`, nicht Teil dieser Änderung.
- Test: `node tools/test-startseite-bilder.mjs`, `tools/test-startseite-designs.mjs`, `tools/test-startseite-vertrauen.mjs` (je Abschnitt
  „Handy (bis 700 px)“: nur Regeln bis 700 px am Dateiende, Wischreihen, Maße, Treffer, Kurzform der Leiste, Mosaik, STL-Frage samt
  Download-Schalter auf `/faq`, Handy-Fassung der Fotos in der Shop-Instanz).

### Startseite am Handy: Zusammenführung und Abnahme

Gerüst (`3067395`), Team a (Konfigurator, Leisten, Dialoge) und Team b (Abschnitte) sind im Zweig `handy` zusammengeführt (01.12.2026, ohne
Textkonflikte; Plan `tmp-tests/redesign/handy-plan.md` 6.4). Am Handy (bis 700 px, hoch und quer) läuft damit die ganze Startseite im neuen
Design — dieselben Abschnitte in derselben Reihenfolge wie am Desktop, eine Gestaltungsquelle (`css/startseite*.css`, je ein Block bis 700 px),
keine zweite Handy-Optik. Bei der Gesamtabnahme nachgezogen:

- **Kopf unterhalb des Konfigurators:** `mobile.js` lässt `body.konf-stuck` stehen, solange der Wächter über dem Fenster liegt — also auch in
  allen Abschnitten danach; der Kopf blieb dort weg (kein Menü, keine Suche, kein Warenkorb). `startseite.js kopfWeg` verlangt jetzt zusätzlich
  `:not(.m-konf-out)`: Fährt am Ende des Konfigurators die Preisleiste aus, gleitet der Kopf im selben Moment zurück, Bühne und Reiter rücken
  im selben Takt darunter (200 ms) und rollen danach mit dem Raster aus; zurück nach oben gleitet er wieder weg.
- **„Weiter“ auf kleinen Handys:** Das Ziel rechnete immer mit angedockter Bühne. Bei 320 × 568 (Bühne voll 250, angedockt 240 px) liegt der
  Schritt so nah am Raster, dass die Bühne beim Ziel noch nicht andockt — der Schritt begann 55 px unter den Reitern. `weiterZiel` prüft die
  Schwellen von `mobile.js` (−48/−20 px) und rechnet sonst mit Kopf + voller Bühne + Reitern (gemessen: 320 × 568 Schritt bei 372 unter den
  Reitern bei 360; 360/390/430 unverändert angedockt, Schritt 12 px unter den Reitern).
- **Preisleiste mit Aktion:** Hinweis zum 30-Tage-Preis, Preis, Streichpreis, Badge, Countdown (in der Serifenschrift der alten Seite und
  mitten getrennt) und Versand machten sie 137 px hoch (`main` 85). Jetzt: Countdown in Inter am Stück, kein Badge in der Leiste (wie früher
  am Handy; Akzent- und Streichpreis zeigen die Aktion, „−15 %“ steht in Aktionsleiste und Aktionsblock), Kaufknopf zweizeilig „In den /
  Warenkorb“, damit der Streichpreis neben den Preis passt — 99 px bei 320–430 px, ohne Aktion unverändert 78 px.
- **Hero-Zeile:** Mit Kundenstimmen begann die zweite Zeile mit dem Trennstrich, und die 44-px-Regel für „Versand“ machte auch die
  Bewertungszeile zum Inline-Block (Sterne klebten am Text). Strich jetzt in der Lücke (umbrochen am Rand abgeschnitten, `clip-path` statt
  `overflow`, damit die Treffer bleiben), die Treffer-Regel gilt nur dem Preis-Link.
- **Fuß bei 320 px:** „Uhren“ wurde zu „Uhre|n“ getrennt (`overflow-wrap: anywhere` im schmalen Flex-Link); jetzt rückt „Coming soon“ ganz
  in die nächste Zeile. (Seit 05.12.2026 steht kein Uhren-Eintrag mehr im Fuß.)
- **Schrift:** Allein die unsichtbare Überschrift „Kategorien“ erbte Fraunces aus `style.css` — das Handy lud dafür 67 kB. Am Handy Inter;
  geladen werden nur noch Jost und Inter.
- **Banner „Mit persönlicher Gravur.“:** Am Handy übernimmt `ss-handy-konfigurator.js` den Klick in der Erfassungsphase (ein Ablauf: Reiter
  Gravur, Landung, dann das Feld); der Nachlauf aus `ss-bilder.js` greift ab 701 px. **Seit 01.12.2026 am Touchgerät kein Fokus** (Julian,
  iPhone: „Link funktioniert nicht bzw. die Seite lädt danach nicht mehr richtig“): Der Fokus 650 ms nach dem Antippen holte unter iOS die
  Bildschirmtastatur mitten in den weichen Sprung — Safari schob die Seite dann selbst zum Feld (unter die klebende Vorschau, an der festen
  Preisleiste vorbei), quer bzw. am iPad (Gravurfeld dort 15 px) zoomte es zusätzlich hinein. Jetzt entscheidet `startseite-daten.js
  fokusSelbst(ev.detail === 0)`: Feinzeiger (Maus) oder Tastatur-Klick → Fokus wie bisher; Touch (`pointer: coarse`) → nach dem Ende des
  Sprungs (`nachDemScrollen`) zwei weiche Ring-Pulse um das Feld (`hervorheben`, `.ss-hervor`, Keyframes in `style.css`; bei reduzierter
  Bewegung nichts) — ein Tipp öffnet die Tastatur. Ab 701 px am Touchgerät (iPad, Handy quer) statt des Ankers ein weicher Sprung direkt
  zum Feld (`scrollIntoView`, Mitte), dann der Ring. Am Touchgerät setzt der Ablauf keine Adresse (`#gestalten` nur mit Maus/Tastatur ab
  701 px als Anker): Neuladen bleibt an der Stelle, Zurück verlässt die Seite wie vorher. Gravur- und Suchfeld haben am Touchgerät auch ab 701 px 16 px Schrift (kein
  iOS-Zoom beim Antippen; bis 700 px galt das schon). Geprüft (Chrome, Touch-Emulation 390 × 844 und 360 × 740, Desktop 1440 × 900): Landung
  auf der Bühne, Reiter 03, Feld über der Preisleiste, Ring sichtbar, kein Fokus; quer 844 × 390 das Feld mittig neben der Vorschau; Enter
  auf dem Knopf → Fokus; `/` und `/#gestalten` laden und neu laden ohne Fehler; Zurück nach dem Banner am Desktop wieder am Banner. Ein echtes iPhone fehlt hier (kein WebKit) — bitte dort nachprüfen.
- **Service Worker `formsam-v7`** (gecachte Styles und Module geändert, `ss-handy-konfigurator.js` und `startseite-dialoge.css` neu) und
  **Offline-Seite im neuen Design:** Bildzeichen in Terrakotta mit Wortmarke, Eyebrow „Keine Verbindung“, „Du bist offline“ in Jost 300,
  Knopf wie `.ss-btn-primaer` (52 px, Tinte, 2 px), Grund `#f6f3ee`, immer hell (auch bei dunklem System); Jost und Inter kommen offline aus
  dem Cache.

**Abnahme** (Chrome-Emulation mit Touch, Belege und Skripte `tmp-tests/fix/hp-m/`):
- 320 × 568, 360 × 740, 390 × 844, 430 × 932, ohne und mit Daten (Aktion, Gutschein, fünf Kundenstimmen mit Hinweis, Siegel/Presse,
  Empfehlungsprogramm, Sets mit Label, „Zuhause“-Fotos): Abschnittsfolge wie am Desktop, nichts doppelt (alte Handy-Abschnitte unsichtbar),
  keine waagerechte Scrollleiste, keine Ziele unter 44 px, keine bunten Emoji/Ausrufezeichen in Bedienelementen, keine doppelten IDs, genau
  eine `h1`, kein `html.dark`, keine Konsolenfehler, keine `/img/studio/*`. Kopf, Preis- und Gestalten-Leiste an elf Stellen der Seite
  (vor, im, nach dem Konfigurator, Abschnitte, Fuß) gemessen und fotografiert.
- Abläufe per Touch: Menü (alle Ziele, Escape, Zurück-Taste, Fokus), Suche, Ankunft auf der Bühne (Hero, Kachel, Menü, Suche, Banner,
  Galerie „Anpassen“), Weiter-Kette bis „Fertig · In den Warenkorb“, Wischen, Vollbild mit Zurück, quer 667 × 375/640 × 360/568 × 320,
  Drehen 390 × 844 ↔ 844 × 390, Wischreihen, Sets in den Warenkorb, Bewertungen, Story-Druck (vier Zeitpunkte), Leiste „Details“, Kontakt,
  `/entwuerfe`, alle Dialoge als Bottom-Sheet, Registrieren/Bestätigen/Konto/Passwort vergessen, Listen, Code, Einreichen samt Freigabe,
  Anfrage, Bestellung per Vorkasse (Mails im Fake-SMTP; PayPal nie ausgelöst), PWA (SW aktiv, `formsam-v7`, Offline-Seite bei
  gestopptem Server).
- Desktop gegen `main` (ganze Seite, reduzierte Bewegung, Live-3D ausgeblendet): 1440 × 900, 1280 × 800, 1024 × 768, 768 × 1024, 844 × 390
  je 0 Pixel bzw. Rundungsrauschen (größte Kanalabweichung 1 von 255; die „Zuhause“-JPEGs dekodiert Chrome je Lauf leicht anders — gleiches
  Markup, gleiche Lage); Entdecken, Warenkorb, Konto, Kasse offen ebenso.
- Leistung 390 × 844 (CPU 4×, 9 Mbit/s, 60 ms, kalt) gegen `main` (alte Handy-Seite): Long Tasks Σ 2,2–2,4 s statt 4,7–4,8 s (größter
  1,1 statt 2,6 s), 767 statt 853–865 kB, CLS 0,003; LCP 1,34–1,51 s statt 0,92–0,99 s — LCP-Element ist weiter `pampas.svg`.
- Offen: Prüfung auf echten Geräten (iOS Safari, Android) vor dem Produktivserver. (Aufräumen der ausgeblendeten Alt-Bausteine: erledigt am
  05.12.2026, die alten Dateien am selben Tag mit Julians OK gelöscht. LCP am Handy
  mit `pampas.svg`: erledigt mit den Fotos vom 03.12.2026 — LCP-Element ist jetzt das Hero-Foto.)

### Startseite am Handy: Nachbesserung nach der Gegenprüfung (01.12.2026)

Zwei unabhängige Prüfungen (Gestaltung/Bedienung und Funktion/Rückschritte, Berichte `tmp-tests/fix/hp-v-gestaltung/`,
`tmp-tests/fix/hp-v-funktion/`); nachgemessen und behoben (Belege und Skripte `tmp-tests/fix/hp-n/`, Chrome-Emulation mit Touch):

- **Kein Rutschen beim Laden:** Mit laufender Aktion wuchs die Handy-Leiste nach 1,4–2,5 s von 36 auf 46 px (zweizeilige Kurzform), und die
  Hero-Zeile wuchs mit Kundenstimmen von 18 auf 44/62 px (Sterne-Link 44 px hoch, Umbruch) — CLS 0,23 (390 × 844) bzw. 0,26 (430 × 932).
  Jetzt Leiste in einer Zeile (siehe „Abschnitte“) und Hero-Zeile in zwei festen Zeilen mit vorab stehender erster Zeile: CLS 0,0000 bei
  320/390/430 mit Aktion und Kundenstimmen (je 2–3 Läufe), ohne Daten ebenso (vorher 0,003).
- **Hero:** Pampasgras mit allen vier Rispen in der Szene (Vasen 53/35/48 statt 62/40/55 % der Szenenhöhe, Spitze 8–12 px unter der Oberkante).
- **Scroll-Sperre:** Hinter Menü-Blatt, Bottom-Sheets und Vollbild scrollte ein Wisch die Seite (665 px), weil `style.css` `html { overflow-x:
  hidden }` setzt. Die Sperre hängt jetzt an `<html>` (gemessen 0 px; im Blatt selbst scrollt es weiter).
- **Konto auch bei 320 px im Kopf;** im Menü-Blatt kleben Konto und E-Mail unten.
- **Bühne:** Randstreifen links und rechts (24 px) — ein senkrechter Wisch am Rand scrollt wieder 145 px wie auf `main` (vorher 0), Drehen in
  der Mitte unverändert.
- **Story:** Druck beginnt über der Gestalten-Leiste (320 × 568: Zeichen endet 34 px darüber, vorher 27 px verdeckt).
- **Kleinigkeiten:** Name in „Beliebte Designs“ 46 statt 38 px Treffer; Satz ohne Trennpunkt am Zeilenrand (Leiste, Fuß, „· 2 Vasen“) und
  ohne „3. | Dezember“ (nur bis 700 px, Desktop unverändert); `theme-color` bleibt Weiß; Gravur-Stil-Chips mittig; Design-Code aus dem Menü
  landet auf der Bühne; „Jetzt gestalten“ nicht doppelt am Gravur-Banner; „Zur Kasse“ klebt im Warenkorb-Blatt; Fotos namens „…-700.webp“
  verschwinden nicht mehr (siehe „Handy-Fassung“); zwei Tests prüften Altdateien, die nicht mehr laden (`mobile-home.js`, `studio.js`) —
  jetzt `ss-handy-konfigurator.js` bzw. `ss-bilder.js druckZeichen`.
- Desktop gegen `main` mit Daten (Aktion, Kundenstimmen, Siegel, Sets, Empfehlungsprogramm; ganze Seite, reduzierte Bewegung, Live-3D
  ausgeblendet): 1440 × 900, 1280 × 800, 1024 × 768, 768 × 1024, 844 × 390 je 0 Pixel.
- Bewusst offen: Bildfassungen eigens fürs Handy (Set-Minis laden die 1×-Datei, Hero die 2×-Datei — neue Zuschnitte brauchen die
  Render-Werkzeuge und ändern den Desktop nicht, sind aber ein eigener Schritt); Rechtsseiten und `/mitmachen` im neuen Design
  (Folgeschritt). Die Altdateien (`mobile-home.js`, `studio.js`, `surface-story.js`, `mobile.css` …) sind seit dem 05.12.2026 gelöscht.

### Startseite: Aufräumen und Auslieferung (Audit, 05.12.2026)

- **Altabschnitte entfernt** (vorher auf allen Breiten `display: none !important`): `.announcement`, alter Kopf `header.topbar` mit
  Hell/Dunkel-Knopf, `.form-hero` samt zweiter H1, `.studio-strip`, „So geht’s“, Formenwelt, Formlabor, Showcase `#produkte`,
  Oberflächen-Story, „Neue Muster“, `.scene-journal`, `.usps-band`, `#galerie`, Handy-Story `#story`, FAQ-Kopie `#faq`, alter Fuß; im
  Konfigurator `.studio-heading`, `.viewer-heading`, `.viewer-watermark`. Es bleibt genau eine H1 (`.ss-h1`). Der alte Kopf ist durch die
  unsichtbaren Stellvertreter `.ss-alt-knoepfe` (`#account-btn`, `#cart-btn`, `#cart-count`) ersetzt. HTML 132 → 113 KB, ≈ 435 DOM-Knoten
  weniger.
- **app.js ohne toten Füllcode:** keine Füller mehr für Hero, Fuß, USPs, Schritte, FAQ und Vertrauenszeile, kein Hell/Dunkel-Schalter, kein
  `productShot`/`loadGallery`/`renderShowcase`. Am Desktop entfallen damit ein `/api/gallery`-Abruf und das Showcase-Foto (186 KB live).
  Übrig: der `zeile`-Zweig von `abPriceHTML` (ohne Aufrufer). Die CSS-Regeln der entfernten Blöcke in `style.css`/`studio.css` sind seit dem
  Aufräumen am selben Tag weg (siehe unten).
- **Auslieferung:** HTML-Kommentare werden beim Ausliefern entfernt (`lib/startseite.js ohneHtmlKommentare`; Import-Map und Inline-Skripte
  bytegleich, Kommentare in script/style bleiben, `<!--[` und `<!-->` unberührt). Die Kerninfos stehen schon ohne JS im HTML
  (`kerninfoEinsetzen` ersetzt nur genau bekannte Tags; Werte aus `server.js startseiteWerte` über dieselben Module wie im Browser); die
  Module setzen sie nach dem Laden noch einmal (gleicher Inhalt). Der Preis des Konfigurators (`#price`, `#cta-mini-price`, `#mb-price`) ist
  der Stückpreis der Startgestaltung (`KONFIGURATOR_START`: Flasche, 15 cm, 100 % Breite, Rippen, erste Farbe der Farbleiste) — während einer
  Aktion also der Aktionspreis statt eines festen „24,90 €“ (vorher stand ohne JS „24,90 €“ neben „In den Warenkorb“, gerechnet wurde 18,67 €).
  Ändert sich die Startgestaltung in `app.js`/`geometry.js`, muss `KONFIGURATOR_START` mit (test-startseite vergleicht). Bei `stlDownload: false` liefert der Server schon `body.stl-aus` und die
  Sätze ohne Download aus. Fehler beim Rechnen der Kerninfos → Auslieferung wie die Datei. Reihenfolge: Kommentare (einmal je Dateistand) →
  Kerninfos → Canonical/OG → JSON-LD; der Zwischenspeicher hängt auch an den Kerninfos, das ETag wechselt also, wenn eine Aktion beginnt
  oder endet.
- **JSON-LD** als OnlineStore mit founder, contactPoint, sameAs und areaServed (siehe Routen `/`). Live steht dort noch kein sameAs: Der
  einzige Social-Link ist der Kurzlink `https://pin.it/…` — für sameAs braucht es die volle Pinterest-Profiladresse. Die Produktseiten
  verwenden denselben Knoten `#organisation`.
- **Sitemap** ohne `/entwuerfe` (Canonical /), dafür `/vasen` samt Produkt- und Set-Seiten; neu `/llms.txt` (siehe Routen).
- **Vorlauf im Kopf:** `index.html` fordert `/api/pricing` und `/api/colors` sofort an (`window.__vorab`, die Preise mit Empfangszeit für die
  Server-Uhr der Countdowns); `content.json` lädt parallel. Fehlt eine gültige Antwort (Netz, 503 im Wartungsmodus), laden `cart.js
  initPricing` bzw. `app.js loadContent` wie bisher selbst. Im Normalfall wird jeder Endpunkt genau einmal abgerufen.
- **Schrift:** kein Fraunces-Preload mehr; `--serif: var(--ss-jost)` im `body.ss`-Block, die alten Regeln aus `style.css` (Preise,
  Aktionsleiste, Countdown) setzen Jost. Die Datei bleibt für Admin, Rechtsseiten, PDFs und die Wartungsseite.
- **Barrierefreiheit:** `#ss-leiste` (`role="region"`, „Hinweise“) und `#aktion-bar` („Aktion“) sind benannte Regionen; das Hero-Foto hat
  den Alternativtext „Drei Vasen von formsam – Twist, Fjordwelle und Voronoi – auf einem Sideboard (KI-Inszenierung)“, die sichtbare Marke
  daneben ist `aria-hidden`.
- Geprüft bei 390 und 1440 px gegen den Stand davor: gleiche Seitenhöhe, gleicher sichtbarer Text, gleiche Lage aller Abschnitte, erster
  Bildschirm 0 Pixel Unterschied (Unterschiede sonst nur in der Live-3D-Fläche und bei noch ladenden Bildern), 0 JS-Fehler. Konto,
  Warenkorb, „In den Warenkorb“ (Zähler 1), Chip „Größe“, `/entwuerfe` und `/?entwurf=` funktionieren. Mit laufender Aktion ist der
  Hero-Preis im ausgelieferten HTML gleich dem Wert nach JS.

### Desktop-Startseite: Szenen und Bilder

Hero, USP-Leiste, Kategorie-Kacheln, redaktionelles Banner und Story samt der Bildwelt (`js/ss-bilder.js`, `css/startseite-szenen.css`,
Bilder `public/img/startseite/`; Herkunft, Konfigurationen und Neu-Rendern: [docs/startseite-bilder.md](docs/startseite-bilder.md)).

- **Fotos (seit 03.12.2026):** Hero, Kategorie-Kacheln und Story zeigen Fotos — KI-Inszenierungen der Entwürfe aus dem Shop (Twist,
  Fjordwelle, Voronoi, Orbit, Flow in ihren Shop-Farben), von formsam erstellt, jedes sichtbar als **„KI-Inszenierung“** gekennzeichnet
  (`.ki-tag` wie bei den Designkarten). Statisch in `index.html` mit `srcset`/`sizes` und festen Maßen, `object-fit: cover`; WebP in mehreren
  Breiten (`foto-*.webp`, Hero 1440 px 42 KB). Herkunft, Größen und Umrechnung: [docs/startseite-bilder.md](docs/startseite-bilder.md).
- **Szenen** (Sets, Designkarten): Wand-Verlauf, diagonaler Lichtstrahl, Sideboard und weiche Schatten sind CSS; die Vasen sind
  freigestellte WebP-Renders der **echten Konfigurator-Geometrie** (`geometry.js`) in je einer gültigen Konfiguration mit echter Filamentfarbe.
  Jedes Element `data-ss-szene="<name>"` wird gefüllt (`banner`, `sets`, `karte`, `uhren`); Sets zeigen nur die Vasen, die wirklich im Set stecken.
- **Hero:** Foto über die ganze Breite (Twist, Fjordwelle, Voronoi auf dem Sideboard rechts), Text links auf der freien Wand; ab 1441 px steht
  das Foto in voller Höhe rechtsbündig und blendet links weich in die Wand; am Handy ein eigener Ausschnitt um die Vasen. Ohne Kundenstimmen
  steht statt Sternen die wahre Preiszeile „Vasen ab … zzgl. Versand“ (`pricing.js abPreis`, günstigste bestellbare Variante); gibt es eine
  Bewertungszeile (`#ss-hero-bewertung`), entfällt sie.
- **Kacheln:** „Vasen gestalten“ (→ `#gestalten`), „Beliebte Designs“ (→ Karussell `#ss-designs` wie Kopf und Hero, Anker mit demselben
  weichen Sprung; ohne Karussell — keine freigegebenen Entwürfe — zu allen Entwürfen), „Sets“ (→ `#sets`, nur wenn es Sets gibt; ist der
  Abschnitt aus, führt sie zu allen Entwürfen). Beide Rückfälle lösen den ersten Link mit `data-ss-alle-designs` aus (ohne Einträge lädt er
  `/entwuerfe`). **Banner** „Mit persönlicher Gravur.“: links Text auf dunkler Fläche, rechts das Foto mit Gravur „Für Mama“ (seit 04.12.2026, KI-Inszenierung); „Jetzt gestalten“ springt zum Konfigurator und
  führt zum Gravurfeld (Maus/Tastatur: Fokus; Touch: kurzer Ring, siehe Handy-Fassung „Banner“).
  **Story:** großes gedrucktes Bildzeichen in Terrakotta (Druck-Animation, siehe oben), Julians Geschichte (Eierbecher), drei Fakten, „Julian · Gründer“ und „Chris · Gründer“, Tags,
  „Mehr über formsam“ (aufklappbar: Herkunft des Namens, „Du entwirfst, wir drucken.“); rechts das Foto „Twist auf dem Frühstückstisch“.
- **Leistung:** sofort lädt das Hero-Foto (1440 px: 42 KB; am Handy 25–46 KB), Kacheln und Story sind `loading="lazy"` mit festen Maßen
  (die Kacheln kommen beim ersten Aufbau meist gleich mit, sie liegen im Vorlade-Abstand); das verborgene KI-Bild des alten Heros lädt nicht
  (`<source>` mit Platzhalter). Tablet (701–1023 px) mit eigener Anordnung, bis 860 px Hero-Foto als Band über dem Text.
- Test: `node tools/test-startseite-bilder.mjs` (Renders: Maße, Konfigurationen gültig und baubar, Banner-Gravur mit Schrift baubar; Fotos:
  Dateien, Breiten, Größen, srcset, Kennzeichnung, nur der Hero sofort; Szenen, Texte, Kontraste).

### Desktop-Startseite: Konfigurator

Abschnitt 5 nach Chris' Entwurf (`#konfigurator`, Sprungziel `#gestalten`; Gravur-Schritt direkt: `#gestalten-gravur`, setzt den Fokus ins
Feld). Es bleibt **ein** Konfigurator (`app.js`) für Handy und Desktop — `css/startseite-konfigurator.css` (nur ab 701 px) ordnet ihn neu,
`js/ss-konfigurator.js` ergänzt die Desktop-Teile. Am Handy sind die neuen Elemente aus (`.nur-desktop`), dort ist alles wie vorher
(Seitenhöhe und Bildschirmfotos aller Reiter pixelgleich).
- **Aufbau:** Kopf mittig („Dein Konfigurator“, „Gestalte deine eigene Vase.“), zwei Spalten im 1360-px-Raster. Links die Live-Vorschau im
  Seitenverhältnis 608 : 700 auf Wand, Lichtstrahl und Tischband (`.ss-szene`, die echte 3D-Bühne ist transparent darüber), klebt unter dem
  Kopf; „Live-Vorschau“, Infoleiste mit „Form · Höhe · Oberfläche · Farbe“ und den Maßen. Rechts 01 Form · 02 Oberfläche · 03 Gravur ·
  04 Farbe mit dem gewählten Wert rechts im Schritt-Kopf, darunter der Preisblock. Unter 861 px eine Spalte, Vorschau oben klebend — außer
  in niedrigen Fenstern (bis 500 px hoch, Handy quer): dort Vorschau (Fensterhöhe − 48 px) und Schritte nebeneinander. Auf schmaler Bühne
  brechen Szenen-Chips und Infoleiste um, nichts endet mit „…“ (siehe „Zweite Nachprüfung“).
- **01 Form:** sechs Kacheln (Flasche 18 cm, Kugel 13 cm, Kurve 18 cm, Tropfen 17 cm, Zylinder 17 cm, Freiform) — Reihenfolge und Höhen der
  formsam-Entwürfe (`studio-designs.js` Twist, Orbit, Flow, Drop, Column, Freiform), Namen der Grundformen wie in Warenkorb, Rechnung und
  Galerie. Ein Klick übernimmt **nur** Grundform, Höhe und Breite (Ereignis `ovju:form`, app.js); Oberfläche, Farbe und Gravur bleiben. Die
  gewählte Kachel zeigt die Höhe, die die Vase gerade hat (wie Kopf, Infoleiste und Preis), die übrigen die Höhe, die ein Klick übernimmt; ein
  zweiter Klick auf die gewählte ändert nichts. Die Kacheln tragen kein `aria-label`: Der Name entsteht aus dem sichtbaren Text und
  unsichtbaren Ergänzungen („Flasche, 15 cm hoch“, „Freiform, Eigene Linie ziehen“ — Label im Namen); `aktualisieren()` setzt nur die Zahl
  (`.ss-k-form-zahl`). Der Wechsel der Flasche-Beschriftung von 15 auf 18 cm nach einem Formwechsel ist gewollt (Starthöhe 15 cm ≠
  Kachelhöhe 18 cm des Twist-Entwurfs); ihn zu vermeiden hieße, die Höhe der Kachel oder die Starthöhe zu ändern (offen für Julian, siehe
  oben „Offen (braucht Julian)“).
  Freiform nimmt die Linie des Entwurfs nur, solange es noch keine eigene gibt, und zeigt den Formen-Editor. Mini-Vasen: SVG aus dem echten
  Profil (`geometry.js`); darüber die gerenderten Mini-Vasen (`/img/startseite/form-<id>.webp`, eingeschaltet mit
  `<div id="ss-k-formen" … data-bilder="an">`) — fehlt ein Bild, bleibt die Silhouette.
- **02 Oberfläche / 03 Gravur / 04 Farbe:** die vorhandenen Knöpfe als Pills (Aufpreis klein aus `/api/pricing`), das Gravurfeld immer offen
  (der Haken `#c-gravur` ist am Desktop aus und folgt dem Text; Aufpreis nur mit Text, Grenze 30 Zeichen, Zähler im Feld, nicht vorbefüllt),
  runde Farbfelder mit Namen (echte Filamente aus `/api/colors`, „Anfrage“-Zeichen, Aufpreis). **Mehr Optionen** je Schritt (Knopf mit
  `aria-expanded`/`aria-controls`) klappt die Feinregler auf: Höhe/Breite/Rand (`#ss-k-fein-form`), Anzahl/Tiefe/Verlauf/Stärke
  (`#surface-sliders`), Schrift/Stil/Schriftfarbe/Größe/Position (`#ss-k-fein-gravur`). Die Hüllen `.ss-k-fein` sind am Handy gewöhnliche Blöcke.
- **Preis:** „Dein Preis“, Preis in Jost 40 px (Aktion mit Streichpreis und § 11-PAngV-Hinweis, Aufpreise, Mengenrabatt wie bisher aus
  app.js), „zzgl. Versand · Lieferung in …“ — die Lieferzeit je Farbe bzw. Farbschrift nach derselben Regel wie Warenkorb und Server
  (`pricing.js itemLieferzeit`, „Lieferzeit auf Anfrage“), „In den Warenkorb“ bzw. „Farbe anfragen“ (52 px), STL-Knopf nur mit Download.
  Ist der Kaufknopf nicht im Bild, klebt die kompakte Preisleiste `#cta-mini` unten (Preis, Versand, Kaufknopf; `.ss-k-an`, sonst `inert`) —
  aber nur, solange das Panel-Ende (Marke `#ss-k-panel-ende`) unter dem Bildschirmrand liegt: sonst stünde sie an ihrem Platz über dem
  Produkthinweis und wiederholte Preis und Knopf direkt unter dem Preisbereich.
  „Sonderwunsch?“ steht am Desktop immer als ganzer Satz, der Produkthinweis (Trockenblumen, 50 °C) unter dem Preis.
- **„Vorschau vereinfacht“** steht nur, wenn es stimmt: Tablet bis 980 px beim Laden (Vorschau mit `quality` 0,55) sowie Gehämmert und Voronoi
  (Druckdatei mit feinerem Raster, `exportRes`). Sonst rechnet die Vorschau mit demselben Raster wie die Druckdatei.
- **Erreichbar bleiben:** Inspiration, Design-Code (anzeigen/eingeben, Galerie einreichen, Listen), Zurücksetzen und Entwurf-Hinweis
  (Werkzeugzeile über den Schritten, auch am Tablet; am Handy „Zurücksetzen“ allein rechts oben über dem Schritt), Szenen und Szenenbilder auf der Bühne, Druck-Ampel (Text in Tinte, der Stand als farbiger Statuspunkt),
  Öffnungs-Hinweis, Vollbild (Tablet), Download.
- **Mausrad über der Vorschau:** Die Bühne klebt neben den Schritten und nimmt die halbe Breite ein — das Rad scrollt deshalb am Desktop die
  Seite, gezoomt wird mit Strg (bzw. ⌘) + Rad oder der Zwei-Finger-Geste des Trackpads (Hinweis „Strg + Mausrad zum Zoomen“); im Vollbild
  wie bisher. Umsetzung: Erfassungs-Hörer an `.stage` (`ss-konfigurator.js radNurMitStrg`), app.js/OrbitControls bleiben unverändert.
- **Haken in app.js** (klein, benannt, am Handy ohne Wirkung): `ovju:form` (nur Grundform übernehmen) und `ovju:zustand` (Stand je
  Preisberechnung: `{ item, anfrage }`, dieselbe Position wie Preis und Lieferzeit).
- **Größenvergleich** (seit 05.12.2026, alle Breiten): letzter Szenen-Chip „Größe“ — kurz, damit sechs Chips in eine Zeile passen; der Titel
  „Größenvergleich: deine Vase auf der Hand einer 1,70 m großen Person“ ist zugleich die Beschreibung für Screenreader (nur mit WebGL; ohne
  deckt die Erklärung die Bühne). Aktiv deckt `#stage-vergleich` die 3D-Fläche: heller Papiergrund statt Wand und Tisch, darin eine
  SVG-Skizze (`js/groessenvergleich.js groessenSkizze`, `role="img"`, Name nur als `<title>` — ein gleiches `aria-label` daneben läse der
  Screenreader doppelt: „Größenvergleich: Eine 1,70 m große Person hält deine Vase (15 cm hoch, Ø 9,2 cm) auf der Handfläche.“). Alles in
  Millimetern: Person für 1700 mm gezeichnet (Anthropometrie: Kinn ≈ 1487, Schultern ≈ 370 breit, Handfläche 1146), Vase = radiale
  Hüllkurve r(y) des Modells auf der Bühne (`huelle`: je Höhenband der größte Abstand eines Eckpunkts von der Achse — dasselbe Maß wie „Ø“;
  für gedrehte und gerippte Formen etwas breiter als die echte Vorderansicht). Der Fuß steht genau auf der
  Handfläche, die Finger krümmen sich erst neben dem breitesten Fuß. **Eierbecher** (falls freigeschaltet) mit Untersetzer: Becher und
  Untersetzer zusammen, so wie sie auf der Bühne stehen (Becher um die Sitzhöhe angehoben) — Höhe des Ganzen, Ø des Untersetzers samt Rand.
  - *Bildfläche:* Die Zeichnung (`.gv-bild`) steht frei von den Bedienelementen: Desktop unter Chips, Druck-Ampel/Szenenbildern (bzw. der
    Öffnungs-Warnung) und über der Infoleiste (Zusammenfassung und Maße bleiben) — `ss-konfigurator.js vergleichRahmen` misst Infoleiste und
    Warnung (`--ss-k-info-h`, `--ss-k-warn-h`); Handy unter der Ampel, neben der Symbol-Spalte, über den Szenen, die Infozeile weicht (die
    Skizze trägt Höhe und Ø selbst), ebenso in niedrigen Fenstern ab 701 px (Handy quer, Tablet-Vollbild quer, bis 500 px hoch: Zeichnung
    bis 16 px über den Rand); Vollbild mit eigener Fläche. Ist die Fläche groß genug (Hand ≥ ≈ 50 px), steht die ganze Person mit
    Maßlinie vom Boden bis zum Scheitel, sonst ein Ausschnitt bis zur Hüfte, der nach unten ausläuft (Maßlinie oben mit Strich, unten offen —
    Desktop 1440: ganz; 1100, Tablet, Handy: bis zur Hüfte; Handy-Vollbild: ganz). Der Bildrahmen hält Platz für die größte Vase und die
    längste Beschriftung frei: Wechselt die Vase, springt die Person nicht. Schrift 13 px (Handy 12 px), auch angedockt ≥ 11 px.
  - *Darunter Studio:* Die 3D-Bühne pausiert hinter der Skizze (`animate`); `zeichne()` zieht vor jeder Aufnahme Größe und Kamera nach —
    Warenkorb-Bild, Galerie-Bild und Produktfotos sehen aus wie aus dem Studio. Szenenbilder sind aus Studio und Vergleich gleich, je
    1200 × 900 (`fotoShooting` stellt die Größe je Bild nach dem Laden der Szene ein; vorher entstanden sie im Studio meist in Bühnengröße,
    weil `animate` → `resize` den Renderer während des Ladens zurückstellte — ein Fehler, den es schon vor dem Größenvergleich gab). Nach
    jeder Aufnahme stellt `shotRestore` im Vergleich das Studio her, auch wenn der Vergleich erst während der Szenenbilder kam (sonst lag
    darunter die Szene von vorher, und das Warenkorb-Bild zeigte z. B. das Café). Andere Chips verlassen den Vergleich und setzen ihre
    Szene; der Dreh-Hinweis ist im Vergleich aus, die 3D-Fläche für Screenreader verborgen.
  - *Aussehen:* Bleistiftstriche 1,1 px (`vector-effect`, auf jeder Bühnengröße gleich), Hauptzug mit Druck (Mitte satter) und feinem
    Nachzug, feste Zufallswerte je Linie (gleiche Eingaben → gleiches Bild), Vase in ihrer Farbe mit Verlauf, Öffnung als Ellipse und Kontur
    ≥ 3:1 gegen den Grund (auch Elfenbein, Perlmutt, Tiefschwarz; geprüft gegen den Ton des CSS-Verlaufs, wo die Vase steht — hell der
    55-%-Stopp, dunkel der hellste), Beschriftung in voller Tinte (≥ 4,5:1 gegen jeden Stopp). Ohne Profil: Zylinder aus Höhe und Breite.
  - *Chip-Zeile:* Sechs Chips (8 px innen wie auf schmaler Bühne, zusammen 363 px) stehen neben „Live-Vorschau“ ab 573 px Bühne in einer
    Zeile; bis 580 px Bühne (Laptop 1280 × 800) weicht die Beschriftung wie unter 560 px und die Chips rücken nach links — eine Zeile also
    bei 701–860 px und ab 981 px (gemessen 1024 × 768 bis 1920 × 1080); in niedrigen Desktop-Fenstern (Bühne bis 410 px, z. B. 1366 × 600,
    1024 × 600) 6 px innen (339 px), eine Zeile ab 363 px Bühne (darunter, etwa 1280 × 540, zwei). Am Tablet zweispaltig (861–980 px, Bühne 390–450 px) brechen sie um („Größe“ in der zweiten Zeile,
    Ampel und Szenenbilder 32 px tiefer; dort passten schon fünf nur knapp). Am Handy ist die Zeile wischbar, „Größe“ steht als letzter Chip
    erst nach dem Wischen im Bild; der aktive Chip bleibt beim Andocken und im Vollbild frei vom Verlauf am rechten Rand
    (`ss-handy-konfigurator.js buehne`).
- Test: `node tools/test-startseite-konfigurator.mjs` (Markup, Stil nur `body.ss`, Kacheln, Lieferzeit-Regel, „Vorschau vereinfacht“, Haken)
  und `node tools/test-groessenvergleich.mjs` (Silhouette aus echten Modellen = Höhe und Ø des Konfigurators, SVG und Beschriftung, Fuß auf der
  Handfläche, Vase und Maßlinien maßstäblich, fester Bildrahmen mit Kopf, Vase und Beschriftung im Bild, Schrift ≥ 11 px, Kontraste gegen
  den CSS-Grund, Rückfälle; Einbau und Aufnahmen nur am Quelltext — das Verhalten im Browser ist von Hand geprüft).

### Desktop-Startseite: Designs, Sets, Suche, Uhren, FAQ

„Beliebte Designs“, Sets, Entdecken-Menü, Suche, die volle Galerie und „Mit formsam Geld verdienen“ am Desktop (`js/ss-designs.js`,
`js/ss-suche.js`, `css/startseite-designs.css`), dazu die eigenen Seiten `/uhren` und `/faq` (`lib/seiten.js`).

- **Beliebte Designs** (Platz „Meistgeliebte Designs“ des Entwurfs; Superlativ und „beliebt bei unseren Kund:innen“ wären ohne Herzen nicht
  wahr): Karussell mit bis zu 8 freigegebenen Galerie-Entwürfen in der Reihenfolge der Galerie (`/api/galerie?sort=beliebt`: hervorgehoben →
  Herzen → Bestellungen; ein Entwurf in einer Farbe auf Anfrage — oder nicht mehr im Shop — weicht an seinem Platz der ersten bestellbaren
  Variante derselben Form, `galerie-regel.js kartenAuswahl`, ohne Variante rückt er ans Ende; Folien als `div`, role=group, „Folie“), Karten 290 px mit Pfeilen, Wischen (scroll-snap), ←/→/Pos1/Ende (Pos1/Ende auch mit Fokus auf der Spur). Bild: Render des kuratierten Entwurfs (Team bilder,
  `data-ss-szene="karte"`, `ss-bilder.js bildFuerKonfig`), sonst das Bild des Eintrags (KI-Bilder gekennzeichnet). **Keine Sterne** (es gibt
  keine Bewertungen je Entwurf); statt dessen „formsam-Entwurf“/„von …“ und „N-mal bestellt“. Preis = genauer Preis der Konfiguration
  (`pricing.js`; bei Aktion durchgestrichen der niedrigste Preis der letzten 30 Tage und darunter sichtbar „Niedrigster Preis der letzten 30
  Tage: …“, `.ss-d-ref`, der Streichpreis ist für Screenreader aus), Farbpunkt = Farbe des Entwurfs, „+N“ = weitere bestellbare Farben im
  Konfigurator. Herz, Detail-Dialog und Warenkorb laufen über `galerie.js` (gleiche Regeln: Herz nur angemeldet und bestätigt); Herzen ohne „0“
  (Zahl erst ab einem Herz).
- **Badges** nur, wenn sie stimmen: Label des Inhabers (Admin → Galerie-Entwürfe → Bearbeiten → „Label auf der Startseite“, z. B.
  „Signature“) > „Bestseller“ (mindestens 5 gezählte Bestellungen und unter den 3 meistbestellten aller freigegebenen Entwürfe; nur, wenn die
  ganze Galerie geladen ist) > „Neu“ (Entwurf aus einem Kundenkonto, vor höchstens 30 Tagen freigegeben — der Startbestand des Shops ist nicht neu)
  > „Empfohlen“ (vom Inhaber hervorgehoben). Regeln: `BADGE` in `js/ss-designs.js`.
- **Sets** (`#sets`, Admin → 🏠 Startseite → Sets): „Startbestand“ (`null`: Trio aus den ersten drei, Duo aus den nächsten zwei
  formsam-Entwürfen nach der Reihenfolge-Zahl — stabil, ohne Label), „Eigene Sets“ (2–4 freigegebene Entwürfe, Name, Beschreibung, Label nur
  wenn wahr, an/aus; höchstens 6) oder „Keine Sets“ (`[]`, Abschnitt aus). Ein Set mit weniger als zwei noch freigegebenen Entwürfen entfällt
  im Shop; ein schon gespeicherter Entwurf, den es nicht mehr gibt (zurückgezogen, Konto gelöscht, vom Admin gelöscht), blockiert das
  Speichern der Einstellungen nicht (Admin zeigt „gibt es nicht mehr, fällt im Shop weg“) — nur neu gewählte prüft der Server streng. Ohne
  Sets entfällt „Sets“ auch in Kopf und Fuß (`data-ss-sets-link`) und auf `/uhren`, `/faq`. Preis = Summe der Positionen über
  `pricing.js linePrice` — Mengenrabatt nur je gleichem Design, wie im Warenkorb. „Set ansehen“
  klappt die Teile auf (Einzelpreise, Detail-Dialog), „Set in den Warenkorb“ legt alle Positionen auf einmal ab — mit `galerieId` wie aus
  der Galerie (unverändert bestellt zählt es für den Entwurf und seine Provision); Farbe nur auf Anfrage → „Farbe anfragen“, voller Warenkorb
  → Hinweis statt halbem Set. Links das Foto des Sets, wenn es genau aus dessen Vasen besteht (`SET_FOTOS`: Trio, Duo), sonst die Szene
  des Sets (Team bilder, nur wenn alle Entwürfe kuratiert und unverändert sind), sonst die Bilder der Entwürfe. Drei Vorteile, alle wahr: ein Klick für alle Vasen, jede einzeln anpassbar, „Einzeln für dich gedruckt – Auf Bestellung, Schicht für Schicht.“ (kein „Unikat“: Sets aus Galerie-Entwürfen sind baugleich). Ankunft über `/#sets` (Link „Sets“ auf `/faq`, `/uhren`): `setsRender` springt einmal zum Abschnitt, sobald er steht (nicht nach eigenem Scrollen); mit `/?set=<Set-ID>#sets` („Set im Shop ansehen“ der Set-Seite) ist genau dieses Set aufgeklappt (danach ohne `?set`). Enthält ein Set eine Farbe auf Anfrage, steht statt der Summe „Preis auf Anfrage“ (Knopf „Farbe anfragen“), mit einem gesperrten Entwurf gar kein Betrag (Knopf „Gerade nicht bestellbar“). Jedes Set hat außerdem eine Produktseite `/sets/<slug>`.
- **Set-Preise** (je eigenem Set im Admin unter „Preis“; `settings.startseite.sets[].preis`, geprüft in `lib/startseite.js setPreisAus`):
  „Summe der Entwürfe“ (`{ art: 'summe' }`, Vorgabe — auch für ältere Daten ohne `preis` und für den Startbestand), „Set-Rabatt in %“
  (`{ art: 'prozent', wert }`, ganze Zahl 1–50) oder „Fester Setpreis in €“ (`{ art: 'fest', wert }`, > 0 in ganzen Cent, höchstens
  10.000 €; Text mit Tausenderpunkt wie „1.000“ lehnt die Prüfung ab, statt ihn als 1,00 € zu lesen). Ein fester Setpreis spart nie mehr
  als 50 % der Summe (wie der Set-Rabatt in %; Tippfehler-Bremse in `setAbzug` — „4,00“ statt „40,00“ verkauft das Set nicht für 4 €).
  Eine unlesbare Regel beim Start kostet nur dieses Set den Setpreis (Summe, Meldung im Protokoll), nicht alle Sets. Schickt ein Admin-Tab
  von vor den Set-Preisen ein Set ohne `preis`, bleibt die gespeicherte Regel dieser Set-ID (nur ein ausdrückliches `{ art: 'summe' }`
  setzt zurück); ebenso bleibt `zuhause.zeigen`, wenn das Feld fehlt. Je Karte
  zeigt der Admin live „Einzeln zusammen 88,87 € → Setpreis 79,98 € (du sparst 8,89 €)“ — gerechnet vom Server mit `computeTotals` und
  den Preisen/Aktionen von jetzt (`POST /api/admin/set-vorschau`, auch ungespeichert); ein fester Setpreis ab der Summe „wirkt nicht“,
  einer unter der Hälfte der Summe steht rot mit „bitte prüf den Festpreis“ (`gedeckelt`), und teilt das Set Entwürfe mit einem anderen
  Set mit Preisregel, sagt die Vorschau das dazu.
  - **Eine Rechnung** (`public/js/pricing.js setRabatte`/`setAbzug`/`setPreisVon`) für Server (`computeTotals`, Vorschau), Warenkorb und
    Kasse (`cart.js`) und den Abschnitt „Sets“ (`ss-designs.js`). Ein Set zählt, sobald alle seine Vasen **unverändert** im Warenkorb
    liegen — auch einzeln aus Galerie oder Karussell hineingelegt: nur Zeilen mit `galerieId`, deren Konfiguration samt Farbe dem
    freigegebenen Entwurf entspricht (`galerieZeile` bzw. im Browser `galerieSig` gegen `/api/pricing → setEntwuerfe`). Steht derselbe
    Entwurf zweimal im Set, braucht ein Stück zwei davon; mehrere Stück → Rabatt je vollständigem Set („(2×)“); eine Vase zählt nur für
    **ein** Set (ein Set, dessen Festpreis nicht wirkt, belegt keine Vasen). Teilen sich Sets Entwürfe (etwa ein Duo als Teil des Trios),
    rechnet `setRabatte` jede Reihenfolge der betroffenen Sets durch (höchstens 6 Sets → ≤ 720 kleine Läufe) und nimmt die Aufteilung,
    die insgesamt am meisten spart (bei Gleichstand die Reihenfolge im Admin) — der Warenkorb ist so nie teurer als der Setpreis, den der
    Abschnitt „Sets“ für ein hineingelegtes Set nennt. Abzug je Stück vom tatsächlich berechneten Stückpreis (nach Mengenrabatt bzw.
    Aktion; Stückpreise in ganzen Cent — Zeile ÷ Menge, der Rest der Cent auf die ersten Stücke, zusammen genau der Zeilenpreis, damit
    n feste Setpreise genau n × Festpreis ergeben): Prozent kaufmännisch in ganzen Cent (`prozentAbzug`), fester Setpreis = Summe −
    Festpreis (nur wenn positiv, höchstens 50 %). Der Abzug wird anteilig nach Stückpreis auf die Zeilen verteilt (`lines[].setOff`).
  - Gilt nur, solange **alle** Entwürfe des Sets freigegeben sind (`setsFuerPreise`); sonst zeigt `/api/startseite` das Set (mit den
    übrigen Vasen) ohne Setpreis (`preis: { art: 'summe' }`), und `/api/pricing → sets` führt es nicht.
  - Anzeige im Abschnitt „Sets“: mit Rabatt „79,98 €“ + „einzeln zusammen 88,87 €“ in der Zeile, aufgeklappt „Setpreis 79,98 €“ und
    „Einzeln zusammen 88,87 € · Du sparst 8,89 €“ — Vergleich mit den heutigen Einzelpreisen, **kein** Streichpreis, kein „statt“, keine
    Prozentangabe (§ 11 PAngV betrifft Preisermäßigungen gegenüber früheren Preisen, nicht einen Bündelpreis). Während einer Aktion vom
    Aktionspreis — dieselben Zahlen wie im Warenkorb. Warenkorb/Kasse: Zeile „🧺 Set-Rabatt „Trio““ mit Betrag, an der Position „🧺 im
    Set „Trio“ – Set-Rabatt unten“.
  - **Reihenfolge der Abzüge** (`computeTotals`): Zwischensumme (nach Aktion und Mengenrabatt) → Set-Rabatte → Warenwert → Gutschein bzw.
    Rabatt eines Partner-Codes (Prozent und Höchstbetrag am Warenwert **nach** Set-Rabatt; der **Mindestbestellwert** wie die
    Versandfreigrenze an der Zwischensumme **vor** dem Set-Rabatt, AGB § 14 — ein Set verdrängt nie einen Gutschein) → Versand → Gesamt. Der Set-Rabatt ist kein Gutschein: er gilt zusätzlich zu Gutscheinen, Partner-Codes, Guthaben,
    Mengenrabatt und Aktionen. Die **Versandfreigrenze** misst die Zwischensumme **vor** dem Set-Rabatt (wie vor Gutscheinen) — ein Set
    macht eine Bestellung nie teurer. Kassen-Tabs von vor den Set-Preisen (ohne `kasseStand: 3`) bittet der Server bei abweichendem
    Betrag ums Neuladen, statt sie mit „Preis hat sich geändert“ in einer Schleife zu halten.
  - Bestellung: `order.sets = [{ id, name, anzahl, off }]`, `order.setRabatt`, `lines[].setOff` (nur wenn ein Set etwas spart). Rechnung
    (HTML und PDF), Bestätigungs- und Status-Mails (`setRabattZeilen`), Admin (Summen im Detail, „🧺 Trio“ in der Liste) und CSV (letzte
    Spalte „Set-Rabatt“) zeigen ihn. PayPal bekommt wie bisher nur den Gesamtbetrag (ohne Aufschlüsselung). Provision und Erstattung
    rechnen mit dem, was die Kundschaft für die Vasen zahlt (`lib/empfehlung.js zeilenPreis`: Zeile − Set-Anteil, dann der anteilige
    Gutschein). Test: `node tools/test-sets.mjs`.
- **Entdecken-Menü:** Alle Entwürfe (`/vasen`, mit JavaScript die Ansicht auf der Startseite; vorher „Entwürfe der Community“), Formen & Oberflächen, So funktioniert es (`/faq#so-gehts`), Häufige Fragen, Über formsam,
  „Mit formsam Geld verdienen“ (nur bei laufendem Programm), Design-Listen, Design-Code eingeben, Individuelles Angebot.
- **Suche „Was suchst du?“** im Kopf, nur im Browser: Formen (Entwürfe der Formenwelt → in den Konfigurator), Oberflächen und Farben (im
  Konfigurator wählen), Galerie-Entwürfe (Titel, Ersteller → Detail), häufige Fragen (`/faq#frage-N`), wichtige Seiten und Funktionen (Konto,
  Warenkorb, Listen, Rechtsseiten …). combobox/listbox mit ↑/↓, Enter, Escape, Anzahl als Live-Region; nur Deutsch (keine Sprachumschaltung).
- **Alle Entwürfe** (`/entwuerfe`; „Alle Designs ansehen“ → `/vasen`, ohne JavaScript die Produktliste des Servers) und **Mit formsam Geld verdienen** am Desktop in der Gestaltung der Startseite
  (gleiche Elemente und Skripte wie am Handy, nur andere Stile).
- **`/uhren`** („Uhren. Coming soon.“): ein wahrer Satz („formsam arbeitet an Uhren aus dem 3D-Drucker.“), kein Bild, kein Preis, kein
  Bestellen; „Gib mir Bescheid“ → `/#uhren-bescheid` öffnet das vorhandene Anfrageformular mit Anlass **`uhren`** (ohne Farbe und
  Design-Code; Server: `ANFRAGE_ANLAESSE`, Admin → Anfragen „⌚ Uhren: Bescheid geben“, Meldung an den Shop, Datenschutzerklärung Abschnitt
  Anfrageformular). Nicht verlinkt (weder Kopf, Fuß, Seitenkopf von `/faq` noch Suche – Audit 12/2026), `<meta name="robots" content="noindex,
  follow">` (`lib/seiten.js rahmen({ robots })`), nicht in der Sitemap. Seite und Formular sagen „wir“
  und nennen, wie lange der Wunsch aufgehoben wird: „bis zu 12 Monate“ (= `ANFRAGE_MONATE`, `lib/seiten.js`, danach löscht der Shop die
  Anfrage; Datenschutzerklärung „Anfrageformular“).
- **`/faq`**: „So funktioniert es“ (drei Schritte aus `content.json steps`) und die Fragen aus `content.json faq` mit Ankern `#frage-N`,
  Platzhalter wie im Shop (Lieferzeit inkl. „einzelne Farben länger“, Liefergebiet, Kontaktadresse), FAQPage-JSON-LD, in der Sitemap. Nur
  hier stehen die Fragen als FAQPage (die Startseite zeichnet sie nicht doppelt aus).
- Beide Seiten: Startseiten-Look (Jost, hell, selbst gehostete Schriften), Kopf mit Bildzeichen und Navigation (Vasen gestalten, „Beliebte
  Designs“ → `/vasen`, Sets, FAQ — ohne Uhren), Fuß mit allen Rechtsseiten,
  funktionieren auch auf dem Handy; hinter dem Wartungstor wie die Startseite, Schutz-Kopfzeilen, ETag/Kompression, `/uhren/` → 301,
  POST → 405; Service Worker: in `PAGE_PATHS` (Netz zuerst, offline die Offline-Seite).
- Test: `node tools/test-startseite-designs.mjs` (Seiten, `/uhren` noindex, „Alle Entwürfe“, Label, Sets, Anfrage „uhren“, Karussell
  (`kartenAuswahl`: nur bestellbare Farben vorn), 30-Tage-Zeile, Herz ohne 0, Sprung `/#sets`, Wartung, Quelltext-Regeln für Karussell/Suche,
  eingeklappte Entwürfe mit DOM-Attrappe, Teilen-Symbol).

### Desktop-Startseite: Bewertungen, Siegel, Story, Aktion, Kontakt, Fuß

Modul `js/ss-vertrauen.js`, Gestaltung `css/startseite-vertrauen.css` (Klassen `ss-t-…`), Admin → 🏠 Startseite (`js/admin/startseite-vertrauen.js`).
Jeder Teil erscheint nur mit echten Daten, sonst bleibt er `hidden` — es gibt keine Platzhalter. (Banner-Text und Story baut Team bilder, siehe
„Szenen und Bilder“.)

- **Aktionsleiste** (`#ss-leiste`, eine Leiste für alles): läuft eine Aktion, steht dort „Name · −15 % auf … · endet in … · Angebotsdetails“
  (Prozentzahl nur mit gültigem 30-Tage-Bezugspreis, `aktionProzentGueltig`, sonst „Aktionspreise auf …“; den Countdown hält `aktion.js` über
  `.aktion-countdown` aktuell, bei Ablauf zeichnet `onAktionEnde` neu). Ohne Aktion ein **beworbener Gutschein-Code** (Admin → Startseite →
  Gutschein; nur aktiv, nicht abgelaufen, ohne Einlösegrenze, kein Guthaben): „10 % mit dem Code … · ab 40,00 € Bestellwert · bis 31.12.2026“.
  Ohne beides der neutrale Satz „3D-gedruckt in Deutschland · Lieferung in …“. Die Handy-Leiste `#aktion-bar` ist ab 701 px aus.
- **Aktionsblock** (`#ss-aktion`, Greige-Band): dieselben Angebote mit den echten Bedingungen — bei der Aktion Geltungsbereich, Ende (deutsche
  Zeit), „im Preis schon abgezogen“, Bezugspreis-Satz nur mit gültiger Prozentzahl, Mengenrabatt zusätzlich oder nicht, Hinweis aus der Aktion;
  beim Code Wert, „Code in der Kasse eingeben“, Warenwert ohne Versand, Mindestbestellwert, „nicht mit Aktionspreisen kombinierbar“ (ohne
  `mitAktion`), ein Code je Bestellung. Gilt eine Aktion für genau eine Oberfläche, wählt „Mit Rabatt entdecken“ sie im Konfigurator.
- **Bewertungen** (`#ss-bewertungen`, Hero-Zeile `#ss-hero-bewertung`, Fuß): nur mit **Pflichthinweis nach § 5b Abs. 3 UWG** und mindestens einer
  Kundenstimme. Anzahl und Schnitt zählen **alle** eingetragenen Stimmen (auch ohne Einwilligung oder „zeigen“), als Zitat (Vorname, Text,
  Datum, „Kauf geprüft“ bei Bestellnummer) erscheint eine Stimme nur mit Häkchen **„Einwilligung zur Veröffentlichung liegt vor“** und „zeigen“.
  Sterne als Grafik mit Textalternative, genau bis zum Schnitt gefüllt (4,8 → 96 %). Vier Karten, „Alle Bewertungen ansehen“ klappt die übrigen
  auf; lange Zitate mit „Weiterlesen“. Der Hinweis steht sichtbar unter dem Schnitt; die Hero-Sterne verlinken dorthin. Keine Szenen auf den
  Karten (kein erfundenes Kundenfoto). **Überschrift:** „Das sagen Kund:innen.“ nur, wenn **jede** Stimme über die Bestellnummer einer
  abgeschlossenen Bestellung zugeordnet ist (`/api/startseite` → `bewertungen.geprueft`), sonst „Stimmen zu formsam.“ — die Behauptung,
  Bewertungen stammten von Käufer:innen, ist ohne angemessene Prüfung stets unzulässig (UWG Anhang zu § 3 Abs. 3 Nr. 23b); der Fußlink heißt
  „Bewertungen“. „Kauf geprüft“ nur mit einer **abgeschlossenen** Bestellung (Rechnung bzw. Abschluss; eine abgebrochene Kasse ist kein Kauf
  und lehnt der Server ab); eine schon geprüfte Nummer derselben Stimme blockiert das Speichern nicht, falls die Bestellung später fehlt.
- **Siegel und Presse** (`#ss-siegel`): Einträge mit Name, Link (bei Siegeln Pflicht: Nachweis), optional Logo und Zusatz; öffentlich nur mit
  Häkchen **„bestätigt“**. Logos lädt der Admin in der eigenen Bild-Kategorie **`logo`** hoch (Dateiname `logo-…`, `PUT /api/admin/gallery?cat=logo`)
  — sie erscheinen nicht in der Foto-Galerie; fehlt die Datei, zeigt die Seite den Namen.
- **„formsam bei dir zuhause“** (`#ss-zuhause`): **seit 01.12.2026 ausgeblendet, bis der Inhaber es einschaltet** — Häkchen „Abschnitt auf der
  Startseite zeigen“ in Admin → 🏠 Startseite → Fotos „bei dir zuhause“ (`settings.startseite.zuhause.zeigen`, Vorgabe `false`; gespeicherte
  Daten ohne das Feld bleiben aus, `/api/startseite` → `zuhause.zeigen`). Julian: mit den bisherigen KI-Fotos „aktuell nicht aussagekräftig“.
  Ohne Häkchen lädt `ss-vertrauen.js` die Fotos gar nicht erst; kein Link und kein Suchtreffer führt dorthin. Eingeschaltet: bis zu fünf
  Fotos der Kategorie Galerie (Admin → Produktfotos & Galerie), Raster 2fr 1fr 1fr. Überschrift nur mit Häkchen „Die Galerie-Fotos zeigen Vasen bei Kund:innen“ (`settings.startseite.zuhause.kundenfotos`) „formsam bei
  dir zuhause“, sonst „Zuhause bei formsam“. KI-Bilder (Dateiname mit `ki`/`ai`) tragen „KI-Inszenierung“. „formsam auf Instagram“ (Marke
  klein, `.nm`) nur mit Link.
- **Kontakt** (`#ss-kontakt`): E-Mail (Antwortadresse wie überall), Telefon nur mit Häkchen, Erreichbarkeits-Satz nur, wenn gepflegt — keine
  Öffnungszeiten; statt Newsletter „Etwas Eigenes im Sinn?“ mit **Individuelles Angebot anfragen** (Anfrageformular) und drei Vorteilen
  (Lieferzeit aus den Einstellungen).
- **Fuß**: Social aus den Daten (Gerüst), darunter die Bewertungszeile; „Bewertungen“ und „Siegel & Presse“ in „Service“ nur mit Daten.
- **Datenschutz**: Abschnitt „Kundenstimmen und Fotos auf der Startseite“ (Einwilligung, Zählung ohne Einwilligung, Bestellnummer nie
  öffentlich) samt Speicherdauer; Stand der Rechtstexte 30.11.2026.
- Test: `node tools/test-startseite-vertrauen.mjs` (Regeln, Anzeige-Helfer, Dateien, Instanz mit Logo-Upload und Datenschutz).

## Oberflächen & Szenen

9 KI-Motive: sechs Formenkarten, Hammerschlag Kupfer, Voronoi, Fjordwelle (weitere Motive am 05.12.2026 entfernt). Alle Materialien zeigen horizontale Druckschichten, auch glänzendes und metallisch schimmerndes PLA. Optimierte WebP-Dateien werden auf der Website verwendet; die PNG-Originale und exakten Prompts sind unter [Bilder und Prompts](docs/generated-scenes.md) dokumentiert. Die Formenkarten (`fdm-card-*.webp`, `fdm-hammer-copper`, `fdm-voronoi`, `fdm-fjord`) gibt es zusätzlich in 700 px Breite (`…-700.webp`, ≈ ¼ der Dateigröße); die Produktseiten (`server.js vasenBilder`) bieten beide per `srcset` an (`sizes`: bis 1023 px 100vw, sonst 50vw — am Desktop ≈ 670 CSS-px, dort lädt schon ein normales Display das Original), Galerie-, Design- und Listenkarten zeigen nur die 700-px-Fassung; die Farbvarianten `fdm-card-*-elfenbein`/`-graphit` gibt es nur in 700 px (dann ohne `srcset`). **Wer ein Motiv austauscht, erzeugt die 700-px-Fassung mit** (gleiches Seitenverhältnis), sonst zeigen normale Displays noch das alte Bild.

**Voronoi** (Muster-ID `skelett`): Vasen erhalten echte unregelmäßige Zellöffnungen mit verbundenen Stegen, stabilem Fuß und geschlossenem Rand. (Eierbecher — derzeit deaktiviert — behalten eine geschlossene Mulde und zeigen das Muster als Relief.) Gravuren erhalten eine geschlossene Auflage. Prüfung: `node tools/check-skeleton.mjs` und `node tools/check-voronoi-topology.mjs`.

**Fjordwelle** (Muster-ID `koralle`): feine geschwungene Rippen auf weiten Wellen. Die Oberfläche bleibt geschlossen; Tiefe bis 6 mm bei Vasen. Prüfung: `node tools/check-coral.mjs`.

Die sieben ursprünglichen Muster bleiben geometrisch unverändert. Ein physischer Probedruck der neuen Muster steht aus; bei Voronoi sind Brücken und gegebenenfalls Stützen im Slicer zu prüfen.

## Features

- **Vasen** (Flasche/Kugel/Tropfen/Zylinder/Kurve), Höhe & Breite frei ziehbar. Eierbecher (Kelch/Schale/Tulpe) sind im Code vorhanden, aber per Schalter deaktiviert (siehe oben)
- **Formen-Editor „Eigene"**: Silhouetten-Punkte per Drag ziehen — komplett eigene Formen; auch per Tastatur (Punkt mit Tab anwählen, Pfeiltasten ±2 %, Bild auf/ab ±10 %, Pos1/Ende)
- **Maße auf der Bühne**: „150 mm hoch · Ø 92 mm · Öffnung Ø 32 mm“ — „Ø“ ist die **größte Breite** der Vase inkl. Muster, Wulst und Gravur (`geometry.js` `info.maxDiameter`, weitester Punkt des Modells von der Achse; entspricht der Druckdatei), nicht mehr der obere Rand. `node tools/test-konfigurator.mjs` vergleicht sie mit der Bounding-Box der Druckdatei
- **Entwurf sichern & Zurücksetzen**: Die aktuelle Gestaltung liegt laufend im Browser (`localStorage` `ovju-entwurf`, nur auf diesem Gerät) und kommt beim nächsten Aufruf zurück — Hinweis im Panel „Dein letzter Entwurf ist wieder da · Neu beginnen“ (Handys verwerfen schwere Tabs gern beim App-Wechsel). Geladen wird über dieselbe Prüfung und Klemmung wie bei Design-Codes; ein unlesbarer oder 30 Tage nicht geänderter Stand wird gelöscht (ein bloßer Besuch schreibt den Stand nicht neu, die Frist läuft also ab der letzten Änderung), nach einer abgeschlossenen Bestellung ebenso (der offene Konfigurator behält das Design, gesichert wird wieder ab der nächsten Änderung) und mit „Zurücksetzen“/„Neu beginnen“; der unveränderte Grundzustand wird nicht gesichert und löscht keinen Entwurf von früher. Ein vor dem Laden angeklickter Entwurf der Formenwelt hat Vorrang.
  Design-Codes (Link `?d=`/`#d=`, Code-Eingabe): Der Code in der Adresse hat Vorrang. Solange das geladene Design unverändert ist, wird nichts gesichert — ein eigener, abweichender Entwurf bleibt erhalten („Dein vorheriger Entwurf ist noch gesichert · Wieder laden“). Bis die Antwort zum Link-Code da ist, wird gar nichts gesichert oder gelöscht; lässt er sich nicht laden (unbekannt, Netz, Neustart), bleibt der Entwurf gesichert und wird angeboten. Eine Änderung gleich nach dem Laden eines Codes zählt schon als Weitergestalten (der Referenzstand entsteht beim Laden). Beim ersten Weitergestalten verschwindet der Code aus der Adresse (sie zeigt dieses Design nicht mehr), Neuladen oder Tab-Verwurf bringt also den Entwurf. Der Entwurf merkt sich seinen Ursprungscode (`von`): Wer denselben Link erneut öffnet, bekommt den Entwurf mit „Original-Design laden“ (verwirft ihn, mit „Rückgängig“). „↺ Zurücksetzen“ (Panel-Kopf, im Touch-Layout am Panel-Ende) stellt alles auf den Anfang, mit „Rückgängig“
- **Oberflächen**: Glatt, Rippen, Wellen, **Lamellen** (tiefe Plissee-Schlitze bis 6 mm), Zickzack (Facetten), Querwellen, **Gehämmert** (gejittertes Kugelkalotten-Gitter mit Facettenkanten — wie handgehämmertes Metall, reproduzierbar), **Voronoi** und **Fjordwelle** — mit Anzahl, Tiefe und **Verlauf**: Spirale, Gegenläufig (V-Optik), Wellenfluss (schlängelnde Rippen) oder Zickzack, jeweils mit Stärke und Anzahl Richtungswechsel. Ästhetik-Klemmen (aus einem Multi-Agent-Design-Review abgeleitet) halten jede Kombination kontrolliert: Rippenlinien-Neigung ≤ 55–62°, Tiefe an Rippenzahl gekoppelt, Wechselzahl an Rippendichte/Höhe gekoppelt, Muster laufen an den Rändern sauber aus. Mesh-Ringe drehen mit dem Verlauf mit und die Auflösung ist ein ganzzahliges Vielfaches der Rippenzahl → Gratspitzen liegen auf jedem Ring exakt auf einem Vertex (keine „Perlenketten“ bei Drall)
- **Aktionen**: Rabatt je Muster, mehrere Aktionen gleichzeitig, Badges und Umschalt-Hinweis im Konfigurator (Admin → Aktionen). Mit einer Aktion zahlt niemand mehr als ohne: ist bei mehreren Stück der Normalpreis mit Mengenrabatt günstiger (Aktion ohne „Mengenrabatt zusätzlich“), gilt er für diese Warenkorb-Zeile — ohne Aktion, ohne Streichpreis. Ein nicht mit Aktionen kombinierbarer Gutschein wird nur abgelehnt, wenn eine Aktion in dieser Bestellung tatsächlich etwas spart. Streichpreis nach § 11 PAngV = **niedrigster Preis der letzten 30 Tage** vor Aktionsbeginn („Niedrigster Preis der letzten 30 Tage: …“), Prozentangaben beziehen sich darauf; Grundlage ist die Preis-Historie `data/preis-historie.json` (Momentaufnahme bei jedem Start und jeder Preis-/Aufpreis-/Aktionsänderung, 90 Tage). Test: `node tools/test-referenzpreis.mjs`. Admin → Aktionen warnt (ohne Sperre), wenn Name oder Hinweis etwas verspricht, das der Shop nicht umsetzt: „Neukunden/Erstbestellung“, „Vorrat/solange … reicht/Restposten/limitiert/nur noch N“ oder „nur heute“ ohne Ende am selben Tag (§ 5 UWG; `admin.js akIrrefuehrend`, Kasten `#ak-uwg-<i>`); Platzhalter des Hinweisfelds „z. B. gilt auch für Sets“
- **Größenaufschlag**: Preis wächst mit dem Volumen relativ zur Normalgröße (relVol = Höhe/Normalhöhe × Breite²; %- und €-Satz im Admin einstellbar, live im Konfigurator sichtbar, Server rechnet verbindlich). Im Konfigurator mit Grund: „inkl. 1,21 € Größenaufschlag (höher als 15 cm | breiter als 100 % | höher und breiter – mehr Material)“ (`pricing.js groesseGrund`), im Warenkorb „Größenaufschlag +…“, Hinweis unter dem Breite-Regler (`#groesse-note`, nur bei Volumen-Aufschlag > 0) — nie „XL“
- **Gravur**: zuschaltbares Extra (Aufpreis im Admin einstellbar, Standard 3 €), 7 Schriftarten (inkl. „Edel" Marcellus & „Kalligrafie" Great Vibes, OFL → Lizenzen in docs/LICENSES.md), Größe & Höhen-Position einstellbar; der Text folgt der Silhouette (Taille/Bauch) und wird um die Wand gebogen. Das Feld zeigt den Text genau so, wie er graviert wird (keine Versalien-Darstellung). Häkchen aus = keine Gravur in Preis, Code und Bestellung, der getippte Text bleibt aber im Feld und kommt mit dem Häkchen zurück. Farbschrift in derselben Farbe wie die Vase: nur ein Hinweis, keine Sperre. Die Gravurschriften (≈ 150 kB) lädt der Konfigurator erst, wenn jemand die Gravur ansteuert
- **16 PLA-Farben mit Finishes**: matt (Bambu-Matte-Palette), glänzend (Glossy) und metallic/Silk (Gold, Silber, Kupfer, Perlmutt) — Finish pro Farbe im Admin einstellbar, gerendert mit MeshPhysicalMaterial (Clearcoat/Metalness) + RoomEnvironment-Reflexionen im Studio. Je Farbe eine eigene **Lieferzeit** und das Häkchen **„auf Anfrage“** (siehe [Farben: Lieferzeit, „auf Anfrage“ und Anfragen](#farben-lieferzeit-auf-anfrage-und-anfragen))
- **Galerie & Produktfotos**: Im Admin (Produktfotos & Galerie) hochgeladene Fotos erscheinen sofort in der „Zuhause bei formsam“-Galerie (sofern der Abschnitt unter 🏠 Startseite eingeschaltet ist); Fotos der Kategorie Vase ersetzen die Render-Bilder der Produktkarten
- **Entwürfe zum Nachbestellen** (Entwürfe-Galerie): freigegebene Entwürfe aus Kundenkonten und von formsam mit Herzen, Teilen-Seite und Direktbestellung — siehe [Entwürfe zum Nachbestellen](#entwürfe-zum-nachbestellen-galerie)
- **Produktseiten** `/vasen`, `/vasen/<slug>`, `/sets/<slug>`: eine Seite je formsam-Entwurf und Set, vom Server geschrieben (ohne JavaScript lesbar, Preis wie die Kasse, Maße, Product/Offer) — siehe [Produktseiten](#produktseiten-vasen-vasenslug-setsslug)
- **Szenen-Vorschau**: Studio + 4 fotoreale CC0-HDRI-Szenen von Poly Haven (Esstisch mit echter Holztisch-Textur — lädt auf allen Breiten erst mit der ersten Holz-Szene, bis dahin Holzton —, Fensterbrett mit Ausblick, Café, Abend) — Environment-Beleuchtung, Trockengräser in der Vase
- **📸 Foto-Shooting**: rendert das aktuelle Design in 4 Szenen als speicherbare PNGs
- **Größenvergleich**: letzter Szenen-Chip „Größe“ — Skizze einer 1,70 m großen Person, die die aktuelle Vase maßstäblich auf der Handfläche hält (2D, live; siehe „Desktop-Startseite: Konfigurator“)
- **Design-Codes & Listen**: jedes Design als kurzer Code zum Teilen und Nachbestellen (alte Codes bleiben gültig; ein unbekannter Code im Link `?d=`/`?l=` meldet sich mit „Diesen Design-Code gibt es nicht …“ bzw. „Diese Liste gibt es nicht …“ und verschwindet aus der Adresse, statt still das Standard-Design zu zeigen; bei vorübergehenden Fehlern — Netz weg, Neustart, Fehlerseite von nginx — kommt „… ließ sich gerade nicht laden – bitte versuch es gleich noch einmal“ und der Code bleibt in der Adresse; dasselbe deutsch im Code-Dialog und bei „Original-Design laden“. Ein Listen-Code im Code-Dialog schließt den Dialog erst, wenn die Liste geladen ist — sonst steht der Grund im Dialog), Design-Listen (z. B. für eine Hochzeit) mit Vorschau, Code und Menge — teilbar per Link (neue Listen-Codes L + 9 Zeichen, angezeigt als `L-ABC-DEF-GHI`; ältere mit 6 Zeichen bleiben gültig; unbekannte Design- und Listen-Codes zählen je IP, siehe Bremsen). Eine Position aus der Entwürfe-Galerie bzw. einem Set behält in der Liste ihre `galerieId` (nur für einen freigegebenen Entwurf mit genau diesem Code, `cleanListItems`) und zählt zurück im Warenkorb wieder für Set-Rabatt und Galerie-Provision. Neue Codes nur mit Werten, die der Konfigurator erzeugen kann (siehe „Eingaben & Schutz“), Eierbecher-Codes nur mit eingeschaltetem Produkt. Vorschaubild je Code: nur das erste (echtes JPEG) gilt, spätere Uploads ändern nichts — ein verunglücktes oder vorab fremd belegtes Bild entfernt der Admin unter Produktfotos & Galerie → „Vorschaubild eines Design-Codes“ (`DELETE /api/design/<CODE>/thumb` mit Admin-Passwort); sobald der Code im Shop geöffnet (Link `?d=`, Code eingeben, Listeneintrag) oder das Design gespeichert wird, lädt der Browser ein neues hoch — auch für ältere Codes, deren Konfiguration der heutige Konfigurator anders speichert. Grenzen: Wer nach dem Entfernen zuerst hochlädt, belegt den Platz wieder (dann noch einmal entfernen); frühere Betrachter sehen das alte Bild bis zu 1 Stunde aus ihrem Browser-Cache
- **STL-Export** direkt im Browser: binär, Millimeter, **wasserdicht/manifold** — slicebar in Bambu Studio, PrusaSlicer & Co. Für Kundschaft **abschaltbar** (Admin → System, siehe [Druckdatei-Download abschaltbar](#druckdatei-download-abschaltbar))
- **Empfehlungsprogramm „Empfehlen & verdienen“**: Provision auf eigene Galerie-Entwürfe für alle Teilnehmenden; persönlicher Link und Code (mit Rabatt für Bestellende nach Wahl) für Personen, die der Inhaber freischaltet; Auszahlung als Guthaben oder per Überweisung/PayPal (siehe [Empfehlungsprogramm](#empfehlungsprogramm-empfehlen--verdienen))
- **Shop-System**: Warenkorb mit konfigurierbaren **Mengenrabatten** (gleiches Design mehrfach → z. B. −35 % ab 4 Stück; Hinweis am Preis „ab 2 gleichen Vasen −10 % · ab 3 −15 %“), Checkout mit Lieferadresse, Vorkasse + **PayPal-Anbindung** (REST, Sandbox/Live — nur Zugangsdaten eintragen)
- **Kasse & Konto (Bedienung)** (`public/js/cart.js`, `auth.js`; Test `node tools/test-kasse-ui.mjs`):
  - **Bestellt wird nur über den Knopf** „Zahlungspflichtig bestellen“ (bzw. bei gewählter Zahlart PayPal nur über den PayPal-Knopf — dann entsteht nie eine Vorkasse-Bestellung). Enter/„Los“ im Gutscheinfeld löst den Gutschein ein, in den übrigen Feldern springt Enter ins nächste Feld (`enterkeyhint`); ein Absenden direkt danach (bis 1 s) zählt nicht — außer der Bestellknopf selbst wurde bedient (Maus, Finger, Enter/Leertaste auf dem Knopf), sonst steht „Zum Bestellen tipp bitte auf „Zahlungspflichtig bestellen““ da. Ein eingetippter, nicht eingelöster Gutschein wird beim Klick erst eingelöst (neuer Gesamtbetrag, dann noch einmal bestellen) bzw. der Grund genannt. „✕ entfernen“ neben der Erfolgsmeldung oder ein geleertes/geändertes Feld nimmt einen Gutschein sofort heraus.
  - **Meldungen** stehen im Dialog über dem Bestellknopf (`#co-error`, kein `alert()`), auf Deutsch; der Server nennt je Feld den Fehler (Name, E-Mail, Straße, PLZ, Ort, Antwort mit `feld`), die Kasse markiert das Feld. Ohne Verbindung/ohne JSON-Antwort: „Es wurde noch nichts bestellt“; ist die Bestellung schon angelegt (Upload/Abschluss abgebrochen): „noch nicht abgeschlossen — noch einmal bestellen, es geht an derselben Stelle weiter“ (schon hochgeladene Druckdateien gehen nicht noch einmal raus, ein verlorener Abschluss wird einfach wiederholt; hochgeladen wird, was beim ersten Klick gesendet wurde). Blieb der **Abschluss ohne Antwort** und wurde danach etwas geändert, fragt der nächste Klick erst nach (`GET /api/order/<ID>/stand` mit `x-order-key`, wartet einen laufenden Abschluss ab, ändert nichts): Ist die Bestellung schon abgeschlossen, gilt sie (Danke-Ansicht mit dem Hinweis, dass spätere Änderungen fehlen — keine zweite Bestellung), sonst beginnt eine neue Kasse mit den geänderten Angaben. **PayPal:** Ist die Zahlung eingezogen, aber das Anlegen ohne Antwort geblieben, heißt es „Deine PayPal-Zahlung ist angekommen … bitte bezahl nicht noch einmal“; der nächste Klick (PayPal-Knopf oder, nach einem Wechsel auf Überweisung, „Zahlungspflichtig bestellen“) schickt dieselben Kassendaten mit derselben Zahlung noch einmal — der Server gibt eine dabei schon angelegte, noch nicht abgeschlossene Bestellung zurück (gleiche E-Mail-Adresse, Antwort mit `wiederholt: true`), nie beginnt eine zweite Zahlung und nie entsteht daneben eine Vorkasse-Bestellung. **Einzug unklar** (PayPal antwortet mit einem Serverfehler oder gar nicht und auch die Nachfrage klärt es nicht — `code: 'unklar'` —, oder die Verbindung zum Shop bricht beim Einzug ab): Die Kasse zieht nach 4 Sekunden von selbst dieselbe Zahlung noch einmal ein (schon eingezogen → der Server findet sie über `ORDER_ALREADY_CAPTURED` und die Nachfrage); bleibt es offen, steht „Ich konnte nicht sicher feststellen, ob PayPal abgebucht hat. Bitte schau kurz in dein PayPal-Konto und versuch es nicht mit einer neuen Zahlung – tipp stattdessen auf „Zahlung prüfen“ …“ da, mit dem Knopf **„Zahlung prüfen“** (`#co-paypal-pruefen`, von `cart.js` angelegt). Auch der PayPal-Knopf und „Zahlungspflichtig bestellen“ prüfen dann dieselbe Zahlung, statt eine neue bzw. eine Vorkasse-Bestellung zu beginnen — erst eine eindeutige Antwort (eingezogen, abgelehnt, Gutschein vergeben, ungültig) gibt die Kasse wieder frei; nach einem eigenen offenen Versuch nur mit der Meldung des Servers (sein 404 ist dann bei PayPal nachgefragt, siehe `/api/paypal/*`), eine Antwort ohne Meldung lässt die Zahlung offen. Der offene Einzug steht samt den Kassendaten der Zahlung (Adresse, Warenkorb, Gutschein) auch in `sessionStorage` (`formsam-paypal-einzug`, nur dieser Tab; gesperrt → nur im Speicher): Nach einem **Neuladen** zeigt die Kasse beim Öffnen „Deine PayPal-Zahlung von eben ist noch nicht geklärt …“ mit „Zahlung prüfen“, und die Bestellung entsteht danach mit genau den Daten, für die bezahlt wurde (was danach in den Warenkorb kam, bleibt dort liegen, siehe unten); ein eindeutiges Ergebnis löscht den Eintrag. Das gilt auch, wenn der Shop nach dem Einzug vorübergehend ablehnt (Wartung 503, Serverfehler, 429 — ohne Erstattung): beim Anlegen bleibt die Zahlung, beim Abschluss die Bestellung gemerkt; verworfen wird eine offene Kasse nur nach einer endgültigen Ablehnung (Guthaben/Gutschein inzwischen eingelöst, storniert). Solange die Kasse läuft (Upload, Abschluss), startet ein weiterer Klick — auch ein Doppelklick auf den PayPal-Knopf — nichts. Setzt ein Klick eine bezahlte bzw. schon abgeschlossene Kasse fort, die danach noch geändert wurde, kürzt die Danke-Ansicht den Warenkorb nur um die bestellten Positionen (was nicht in der Bestellung ist, bleibt liegen) und sagt dazu „… was du danach in der Kasse geändert hast, ist darin nicht enthalten … Was nicht in dieser Bestellung ist, liegt weiter in deinem Warenkorb.“ — ebenso nach einem offenen PayPal-Einzug, wenn der Warenkorb inzwischen andere Positionen hat als die gemerkte Zahlung (verglichen werden nur die Positionen, die Felder der Kasse sind nach dem Neuladen leer). Mit Guthaben hält eine eigene, nie abgeschlossene Kasse es nicht fest (siehe „Versand, Gutscheine, Guthaben“) — eine neue Kasse mit den geänderten Angaben geht also auch dann.
  - **PLZ** wie das Liefergebiet (Admin → Shop-Angaben): „Deutschland“ (Standard) → 5 Ziffern, nicht mit 00, bei 4 Ziffern der Hinweis auf die führende 0; steht dort mehr, 4–5 Ziffern — gleich in Kasse, Konto-Adresse und Server (`plzFehler`).
  - **Danke-Ansicht**: Gesamtbetrag (mit Guthaben auch „zu zahlen“), bei 0 € „Nichts zu zahlen“, bei Vorkasse Empfänger, IBAN, BIC, Bank, Betrag und Verwendungszweck (Bestellnummer) wie auf der Rechnung, IBAN zum Kopieren — aus der Antwort von `/complete` (`zuZahlen`, `gesamtbetrag`, `bank`, nur mit dem Schlüssel der Bestellung; ältere Tabs lesen die Felder nicht).
  - **Farbschrift**: die Schriftfarbe steht mit Namen in Warenkorb, Kasse, Rechnung („Gravur „…“ (Farbschrift, Schriftfarbe Tiefschwarz)“) und Mails; neue Bestellungen speichern ihn als `lines[].textColorName`, ältere nehmen ihn aus der Farbliste — „3MF, 2 Filamente“ steht nur noch auf dem Druckzettel.
  - **Aktions-Ersparnis wie in der Kasse**: Beim Bestellen rechnet der Server mit `public/js/pricing.js` (derselbe Stand wie `/api/pricing` und `/api/colors`, gesetzt von `preisRegelStand()`) nach und speichert je Aktionszeile `aktionRef` = `{ preis, prozent, ersparnis }` gegenüber dem niedrigsten Preis der letzten 30 Tage (bzw. `null`) und je Aktion `ersparnisRef`/`prozentOk`. Rechnung und Mails nennen danach „Aktionspreis (Name): −11 % gegenüber dem niedrigsten Preis der letzten 30 Tage (für 2 Stück: 44,82 €)“ bzw. ohne Bezugspreis nur „Aktionspreis (Name)“, unter der Zwischensumme „Aktion „Name“ [−20 %] auf …: Ersparnis gegenüber dem niedrigsten Preis der letzten 30 Tage“ — die Prozentzahl der Aktion nur, wenn die Kasse sie auch nennt. Ältere Bestellungen (ohne die Felder) behalten „Normalpreis … · Aktion −X %“.
  - **Konto**: Standard-Lieferadresse mit `autocomplete`/`inputmode`, nur vollständig (Straße, PLZ, Ort) oder ganz leer; „Speichern“ meldet den Grund (auch ohne Verbindung), bei abgelaufener Anmeldung öffnet sich die Anmeldung. Nach dem Abmelden leert die Kasse Name, E-Mail und Adresse, soweit sie noch die Kontowerte zeigen (selbst Getipptes, Gutschein und Warenkorb bleiben). Eingegangene Widerrufe stehen im Konto an der Bestellung („↩️ Widerruf eingegangen: Datum (WR-…)“, `/api/auth/me` → `orders[].widerrufe` nur Referenz und Zeitpunkt).
  - Kundentexte zu Voronoi sprechen nicht mehr vom Slicer („Brücken und Stützen prüfe ich vor dem Druck“); der Slicer-Hinweis steht auf dem Druckzettel.
- **Versand, Gutscheine, Guthaben** (Server `computeTotals`, Browser `pricing.js summen` — gleiche Regel): Die Versandfreigrenze misst den Warenwert nach Aktion und Mengenrabatt, aber **vor** Set-Rabatt, Gutschein und Guthaben — ein Set oder Gutschein macht eine Bestellung nie teurer. Set-Rabatte (siehe Set-Preise) kommen vor dem Gutschein; Prozent und Höchstbetrag eines Gutscheins gelten am Warenwert nach Set-Rabatt, der Mindestbestellwert wie die Versandfreigrenze an der Zwischensumme davor (AGB § 14). Ein Rabatt-Gutschein mindert höchstens den Warenwert; ein Guthaben ist ein Zahlungsmittel und deckt auch den Versand. Ist danach nichts mehr zu zahlen (0,00 €), gilt die Bestellung mit dem Abschluss der Kasse als bezahlt („Nichts zu zahlen“ in Kasse, Erfolgsmeldung und Rechnung, ohne PayPal) — eine nie abgeschlossene 0-€-Kasse bleibt offen wie jede abgebrochene Kasse. Freigrenze 0 € = immer versandkostenfrei. Optional je Gutschein: „gültig bis“ (Datum, einschließlich) und „höchstens n Einlösungen“ (nicht für Guthaben; es zählen abgeschlossene bzw. bezahlte Bestellungen und eingezogene PayPal-Zahlungen, dazu laufende Kassen anderer Kundinnen der letzten 30 Minuten bzw. ihre PayPal-Zahlungen der letzten 2 Stunden — je E-Mail-Adresse höchstens ein Platz, egal wie oft sie klickt, und keiner zusätzlich, wenn dieselbe Adresse den Code schon fest eingelöst hat (eine nach dem geschlossenen PayPal-Fenster liegen gebliebene Zahlung neben der bezahlten hält keinen zweiten Platz); eigene offene Kassen und eigene, nicht eingezogene PayPal-Zahlungen sperren den Code nie, auch nicht nach einem Geräte- oder Anschlusswechsel; beim Abschluss wird nachgeprüft, sonst „bitte starte die Kasse neu“; je IP und Code höchstens 3 verschiedene E-Mail-Adressen in der Stunde, damit nie abgeschlossene Kassen mit Wegwerf-Adressen eine „die ersten 50“-Aktion nicht für alle belegen — wiederholte Klicks und die Vorkasse derselben Kundin zählen nie neu). **PayPal — doppelte Einlösung wird beim Geld verhindert:** Beim Anlegen (`/api/paypal/create`) wird nichts gelöst oder ersetzt; jede Zahlung reserviert mit ihrem eigenen Zeitpunkt, sofort, noch bevor PayPal antwortet (zwei gleichzeitige Kassen bekommen den letzten Platz nicht beide; scheitert die Anlage, ist er wieder frei). Vor dem Einzug (`/api/paypal/capture`, synchron vor dem Aufruf bei PayPal) prüft der Server, ob die Einlösung noch passt — gezählt werden feste Einlösungen und andere eingezogene bzw. gerade einziehende PayPal-Zahlungen, auch eigene (zwei Tabs, Gerätewechsel, Vorkasse derselben Kundin, letzter Platz an zwei Kundinnen gleichzeitig, Zahlung jenseits ihres 2-Stunden-Fensters). Passt sie nicht mehr: 409 `code: 'gutschein'` „Der Gutschein … ist inzwischen vergeben – es wurde nichts abgebucht. Bitte starte die Bezahlung ohne ihn neu.“ (Guthaben: „… inzwischen anderweitig eingelöst …“), PayPal wird nicht aufgerufen, die ID ist verbraucht. Ab dem Einzug zählt die Reservierung fest, bis die Bestellung sie übernimmt (der Checkout bucht über die Preisgarantie ohne neue Prüfung und vermerkt die Einlösung der Bestellung im selben Schritt schon fest — ein gleichzeitiger Einzug einer zweiten Zahlung, während der Checkout noch schreibt, bekommt 409) bzw. bis die Preisgarantie nach 3 Stunden aufgeräumt wird (nicht bei unklarem Einzug, siehe `/api/paypal/*`); bei „abgelehnt“ und sicher nicht erfolgtem Einzug („fehler“, bzw. ein unklarer Einzug, zu dem die Nachfrage später keinen Einzug findet) gilt sie wieder wie vorher bzw. ist frei. Blockiert die eigene noch ungeklärte PayPal-Zahlung den Gutschein bzw. das Guthaben der Kundin, sagt die Kasse „Deine PayPal-Zahlung mit „…“ wird gerade noch geklärt – bitte bezahl nicht noch einmal …“ statt „vergeben“ bzw. „vollständig eingelöst“. Dasselbe gilt für ein Guthaben: Eine Kundin hält ihr Guthaben gegenüber anderen einmal, egal wie viele PayPal-Fenster sie öffnet — offene Reservierungen nur, soweit sie über das hinausgehen, was dieselbe Adresse schon fest eingelöst hat —, für sich selbst gar nicht. **Codes nicht erratbar wählen:** Unbekannte Codes zählen in der Bremse gegen Code-Raten (siehe Bremsen), ein Wort wie „FREUNDE“ findet ein Wörterbuch trotzdem schneller als „FREUNDE-7KQ2“ — der Admin schlägt für Gutscheine mit hohem Rabatt oder Höchstzahl eine zufällige Endung vor (🎲). Ein Guthaben hält eine nie abgeschlossene Kasse höchstens 2 Stunden fest, gegenüber derselben Kundin (gleiche E-Mail-Adresse, ohne PayPal-Zahlung) gar nicht — etwa nach einem Abschluss ohne Antwort und einer Änderung in der Kasse; doppelt einlösen geht trotzdem nicht, weil der Abschluss nachprüft und die Einlösung im selben Schritt fest vermerkt. Preis-/Warenkorb-/Kassentexte nennen bei Regelbesteuerung „inkl. MwSt.“, als Kleinunternehmer „keine USt. nach § 19 UStG“. Tests: `node tools/test-referenzpreis.mjs` (Regeln im Browser, pricing.js) und `node tools/test-kasse.mjs` (Server, Belege, Admin-Abläufe)
- **Bestellnummern** `FS-YYMMDD-XXXXXX`; ältere Bestellungen mit `OV-…` bleiben überall gültig (Konto, Admin, Widerruf)
- **Rechnungen & Gutschriften**: Firmendaten, § 19 UStG oder USt (Betriebsart und Satz stehen ab der Rechnung in `order.steuer`; Gutschrift und Stornorechnung folgen der Rechnung, nicht der Einstellung am Ausstellungstag — ältere Bestellungen: abgeleitet aus ihrer `rechnung.html`; die Storno-USt ist Rechnungs-USt minus Gutschrift-USt), bei Regelbesteuerung „Leistungszeitpunkt: voraussichtlich <Monat Jahr>“ bzw. das Versanddatum, wenn schon versandt; Zahlungshinweis nach Zahlungsstand (bezahlt / nichts zu zahlen / Überweisung). Fortlaufende Nummern mit **automatischem Jahreswechsel** (steht im Präfix eine Jahreszahl, z. B. `RE-2026-`, stellt der Shop sie beim ersten Beleg im neuen Jahr um und beginnt wieder bei 1). Eine Nummer, die schon auf einem Beleg steht, wird nie ein zweites Mal vergeben (auch nicht nach einem zurückgesetzten Präfix); ein Präfix mit vergangenem Jahr lehnt der Admin ab, ebenso gleiche Präfixe für Rechnung und Gutschrift; ein veralteter Admin-Tab schickt das Präfix nur, wenn es wirklich geändert wurde. Jede Belegnummer wird erst an der Bestellung gespeichert und dann in die Datei geschrieben — Beleg und Bestellung tragen immer dieselbe Nummer; scheitert das Speichern, geht die Nummer zurück oder die Lücke steht mit Grund in der Admin-Übersicht (`settings.belegLuecken`). Guthaben (Gutschrift-Codes) steht auf der Rechnung als Anrechnung: Gesamtbetrag und USt ohne Abzug, danach „abzüglich Guthaben“ und „Zu zahlen“ (es mindert weder den Gesamtbetrag noch die Versandkostenfreiheit). Aktions-Ersparnisse stehen direkt unter der Zwischensumme („in den Preisen enthalten“). Korrekturbelege heißen „Gutschrift (Rechnungskorrektur)“. Wird eine Bestellung mit Rechnung storniert, entsteht eine **Stornorechnung** (`storno.html`, Nummer aus dem Gutschrift-Kreis). Ausgestellte Belege (`orders/<ID>/rechnung.html`, `gutschrift.html`, `storno.html`) werden **nie neu geschrieben** — alte Rechnungen behalten ihr damaliges Aussehen (GoBD), nur neue Belege erscheinen im formsam-Design. Jeden Beleg gibt es auch **als PDF** (siehe [Rechnungen und Rechtstexte als PDF](#rechnungen-und-rechtstexte-als-pdf))
- **Zugriffsschlüssel für Belege und Modelldateien**: jede neue Bestellung bekommt `order.accessKey` (16 Zufallsbytes, base64url). `orders/<ID>/rechnung.html`, `gutschrift.html`, `storno.html` (auch als `.pdf`) und `*.stl`/`*.3mf` gibt es nur mit `?k=<accessKey>` (Links in Kasse, Mails, Konto, Admin) oder mit dem Admin-Passwort im Header `x-admin-key` — falscher/fehlender Schlüssel → 404, nach 20 Fehlgriffen je IP in 15 Minuten → 429. Upload und Abschluss in der Kasse schicken den Schlüssel als `x-order-key`. Bestellungen von vor dem Schlüssel (ohne `accessKey`) bleiben wie bisher über die Bestellnummer abrufbar. Das Konto zeigt Gastbestellungen mit derselben E-Mail-Adresse erst, wenn die Adresse bestätigt ist (Link aus der Willkommensmail bzw. „Link erneut senden“, gilt nur zusammen mit der Anmeldung in genau diesem Konto; ein Passwort-Reset bestätigt ebenfalls); Beleg-Links und Guthaben-Codes gibt es dort nur für Bestellungen des eigenen Kontos. Ein unvollständiger oder falscher Beleg-Link zeigt eine Hinweisseite statt JSON. Der Schlüssel steht nicht im CSV- und nicht im JSON-Export
- **E-Mails** (`lib/mailer.js`, `lib/mail-templates.js`, SMTP ohne Dependencies): Bestellbestätigung (im Anhang die Rechnung, AGB und Widerrufsbelehrung als PDF) mit Lieferzeit und „Ich drucke deine Vase jetzt einzeln für dich.“ (Vorkasse: „Ich drucke deine Vase einzeln für dich, sobald deine Zahlung da ist.“), Annahme des Angebots (AGB § 3), Zahlungsfrist 14 Tage (AGB § 8, Zahl aus `lib/lieferfrist.js`) und § 19- bzw. „inkl. MwSt.“-Hinweis; bei 0 € (Guthaben deckt alles) keine Zahlungsaufforderung. Dazu Willkommen, Passwort, Status-Mails, Reklamation, Widerrufs-Eingang, Zahlungserinnerung; Kopf mit Logo-Bild von der eigenen Domain (`/img/brand/formsam-mail.png`), Fußzeile mit Anbieter und Links zu Impressum · Datenschutz · AGB · Widerruf. Knöpfe „Bestellung im Konto ansehen“ (`/?konto` öffnet das Konto) nur bei Bestellungen aus einem Kundenkonto, Gäste bekommen den Rechnungslink. Die Anrede nimmt den Vornamen ohne Anrede/Titel („Dr. Anna Schmidt“ → „Hallo Anna,“, auch „Dr. med. dent.“, „Dr. rer.nat.“, „Dr.-Ing.“); was nicht wie ein Name aussieht (Link, Domain, Ziffern), ergibt „Hallo!“. Die Bestätigung nennt die Produkthinweise in Kurzform und den Wortlaut, dem in der Kasse zugestimmt wurde; bei Guthaben stehen die Summen wie auf der Rechnung (Gesamtbetrag · abzüglich Guthaben · Zu zahlen) — ebenso in der Kasse und in der Meldung an den Shop; Status-Mails nennen den Gesamtbetrag wie Rechnung und Stornorechnung („davon … mit Guthaben … beglichen“).
  - **Zustellung:** Automatische Mails gehen in eine Warteschlange und werden bei vorübergehenden Fehlern wiederholt — sofort, nach 1 min, 10 min, 1 h, 6 h und 24 h (gut 31 Stunden); der Stand steht in `data/mail-outbox.json`, nach einem Neustart geht es zum geplanten Termin weiter. Endgültig gescheiterte Mails (5xx, alle Versuche verbraucht) zeigt die Admin-Übersicht als Hinweis (Zähler am Bereich E-Mail), dort „Erneut“ oder „Ausblenden“. An der Bestellung stehen Zustellung bzw. Fehler in der Historie, erst nach dem Endstand („E-Mail „…“ → …“ bzw. „nicht zugestellt“); `order.mailsSent[key]` ist reserviert, solange eine Mail unterwegs ist (je Status nur eine automatische Mail), und fällt bei einem endgültigen Fehler wieder frei.
  - **Versandprotokoll** (Admin → E-Mail): `data/mail-outbox.json` hält nur Kopfdaten (500 Einträge); den Inhalt nicht zugestellter Mails legt der Shop je Eintrag in `data/mail-outbox/<id>.json` ab (bei ausgeschaltetem Versand ohne Anhänge, höchstens 90 Tage — geprüft beim Start, bei jeder neuen Mail und täglich —, insgesamt höchstens 50 MB) und löscht ihn nach der Zustellung (so steht es in der Datenschutzerklärung). „Erneut“ geht bei nicht zugestellten Mails aus dem Speicher (wartende: ohne die Wartezeit) und bei zugestellten Bestellmails (Bestätigung, Status, Reklamation, Zahlungserinnerung, Widerruf, Admin-Meldungen), die der Shop dafür aus der Bestellung neu erzeugt — dabei kommen fehlende Anhänge (Rechtstexte, Beleg-PDFs) wieder dazu. Passwort-/Bestätigungslinks und Freitext lassen sich nach der Zustellung nicht erneut senden (dort „→ Bestellung“: in der Bestellung neu senden). Ältere Protokolle (Inhalt samt Anhängen in `mail-outbox.json`) übernimmt der Shop beim Start automatisch; wartende Mails daraus stehen nach der Zustellung nur einmal in der Historie (der alte Stand hatte sie schon beim Einreihen vermerkt). Ist `mail-outbox.json` beim Start beschädigt, legt der Shop sie als `mail-outbox.json.defekt-<Zeit>` beiseite, löscht keine Inhalte und holt jede gespeicherte Mail als „nicht zugestellt“ zurück (Admin-Hinweis; automatisch gesendet wird nichts, weil unklar ist, ob sie schon zugestellt war — bitte prüfen und „Erneut“).
  - **Kopfzeilen:** automatische Mails mit `Auto-Submitted: auto-generated` (keine Abwesenheitsnotizen zurück), Meldungen an den Shop (neue Bestellung, Widerruf, PayPal) mit Reply-To = Kundin, Absendername als einfacher Text. Domains mit Umlauten gehen als Punycode raus; Umlaute vor dem @ nur über einen Server mit SMTPUTF8, sonst endgültiger Fehler mit klarer Meldung. Admin-Adresse: auch mehrere (Komma), ungültige Einträge fallen weg, bleibt keiner, geht die Meldung an die Firmen-Adresse.
  - **SMTP-Zugang:** Ein leeres Passwortfeld behält das gespeicherte Passwort nur für denselben Zugang (Host, Port, Benutzer, nicht auf „unverschlüsselt“ heruntergestellt) — Testmail und Speichern verlangen sonst das Passwort neu, damit es nie an einen anderen Server geht. STARTTLS bricht ab, wenn der Server vor dem Handshake noch Klartext nachschiebt. Verwechslungen SSL/TLS ↔ STARTTLS (465/587) melden sich mit einem passenden Hinweis.
  - Ohne SMTP landen Mails nur im Protokoll. Test: `node tools/mail-test.mjs --smoke` und `node tools/test-mail.mjs`
- **Admin-Zentrale** (`/admin`; bei einer Neuinstallation steht ein zufälliges Admin-Passwort einmal im Server-Protokoll — siehe [Admin-Passwort](#admin-passwort)):
  - Übersicht: Umsatz (gesamt/30 Tage — nur bezahlte Rechnungen, Rechnungsbetrag inkl. Guthaben-Anteil, abzüglich Gutschriften/Erstattungen, stornierte zählen nicht; offene Vorkasse-Rechnungen als Zusatzzeile „+ … offen“; das 30-Tage-Diagramm rechnet genauso), „Zahlung ausstehend“ ohne nie abgeschlossene Kassen (die stehen mit Abzeichen „Kasse abgebrochen“ in der Liste; unbezahlt löscht der Shop sie nach 14 Tagen selbst, siehe [Druckdateien](#druckdateien-uploads)), offene Drucke, Ø Bestellwert, meistbestellte Farben & Produkte, offene Widerrufe, fehlende Pflichtangaben (auch: Steuernummer als Kleinunternehmer, Platzhalter-IBAN oder falsche IBAN-Prüfziffer, Lücken im Nummernkreis), nicht zugestellte bzw. wartende E-Mails
  - Bestellungen: Suche & Status-Filter, aufklappbare Details, Sendungsnummer, interne Notizen, E-Mails (Bestätigung, Status-Mails wie Druckstart/Versand, Freitext, Vorschau) und für offene Vorkasse-Bestellungen „💶 Zahlungserinnerung senden“ (Bankverbindung, Nachfrist 7 Tage, aber nie vor dem Ende der Zahlungsfrist — 14 Tage nach der Bestätigung, gezählt in Kalendertagen —; Hinweis auf AGB § 8 erst nach Ablauf der Zahlungsfrist, eine frühere Erinnerung kündigt keine Stornierung an; höchstens eine am Tag, auch bei Doppelklick oder „Erneut“; „Erneut“ erzeugt sie immer frisch — nach einer Zahlung oder einer heute schon zugestellten Erinnerung wird nichts gesendet; nicht für abgebrochene Kassen; keine Automatik), Reklamation mit Gutschrift (nur zu einer Rechnung, nicht nach Storno, höchstens der bezahlte Betrag inkl. Guthaben-Anteil minus frühere Gutschriften; per PayPal höchstens der PayPal-Betrag), CSV-Export (am Ende: Rechnungsbetrag, davon Guthaben, Gutschriftbetrag, Set-Rabatt; „Summe“ bleibt der zu zahlende Betrag). „Storno aufheben“ geht nur ohne Stornorechnung und solange ein eingelöstes Guthaben noch frei ist (sonst 409 — neuer Auftrag = neue Bestellung); eine Rechnung über 0,00 € (100-%-Gutschein) braucht keine Stornorechnung, dort bleibt das Aufheben möglich; „Bezahlt“ mit offener Zahlung lehnt der Server ab, ebenso „bezahlt“ oder einen weiteren Status für eine nie abgeschlossene Kasse (409 — keine Rechnung, keine Bestätigung; auch der Druckstatus einer Position ändert dort den Bestellstatus nicht, und sie steht nicht in der Druckwarteschlange). Ein Storno einer solchen unbezahlten Kasse geht ohne Mail an die Kundschaft (sie hat nie eine Bestätigung bekommen); nötig ist es nicht.
  - **PayPal prüft noch** (Einzug PENDING, `order.paypalAusstehend`): Die Bestellung ist angelegt und abgeschlossen (Rechnung, Bestätigung), aber **nicht bezahlt** — nicht in der Druckwarteschlange, nicht im Umsatz (Financial Deep Dive: „Offen“), Gutschein bzw. Guthaben stehen trotzdem fest (Preisgarantie). Bestellliste „⚠️ PayPal prüft noch“, im Drawer und in der Admin-Mail „PayPal prüft die Zahlung noch – erst drucken, wenn sie in deinem PayPal-Konto als abgeschlossen steht, dann ‚Zahlung eingegangen‘ markieren“ (mit dem Grund laut PayPal), Eintrag im Verlauf, in der Übersicht unter „Zahlung ausstehend“. „✓ Zahlung eingegangen“ bucht sie wie eine Überweisung (Status-Mail „PayPal hat deine Zahlung … bestätigt“). Die Kundschaft bekommt nie eine Überweisungsaufforderung oder IBAN: Bestätigung, Rechnung/PDF und Danke-Ansicht sagen „PayPal prüft deine Zahlung noch – sobald sie bestätigt ist, lege ich los“ (keine Zahlungserinnerung). Lehnt PayPal sie später ab, stornieren — die Stornomail geht auch bei einer nie abgeschlossenen Kasse raus („Falls du schon per PayPal bezahlt hast, erstatte ich dir den Betrag zurück“), die Stornorechnung sagt „Du musst nichts zahlen …“. Leere Preisfelder (Grundpreise, Gravur, Größenaufschlag, Versand) speichert der Admin nicht als 0, sondern meldet sie — 0 gilt nur, wenn sie dasteht
  - Liste und Detail: Bestellungen und „Letzte Bestellungen“ chronologisch (Bestellzeit, neueste oben — auch vor dem Altbestand `OV-…`), je 200 Zeilen mit „Weitere … zeigen“; die Suche findet auch eingelöste Gutschein- und Guthaben-Codes; das Detail zeigt unter den Positionen die Summen wie die Rechnung (Zwischensumme, Set-Rabatte, Gutschein, Versand, Gesamtbetrag, bei Guthaben „abzüglich Guthaben“ und „Zu zahlen“). Netz- und Serverfehler erscheinen als rote Meldung („Keine Verbindung zum Server – nichts gespeichert“); CSV, Backup, Kontodaten und Fotos gelten nur als gespeichert bzw. hochgeladen, wenn der Server es bestätigt. Gilt das Passwort mitten in der Arbeit nicht mehr (anderswo geändert), schließt der Admin Detail und Dialoge, bittet um neue Anmeldung und öffnet danach die Bestellung wieder — mit der getippten, noch nicht gespeicherten Notiz
  - **Veraltete Tabs** (Admin auf Handy und Rechner): Bestelländerungen schicken den Stand mit, auf dem sie beruhen (`stand`: Status, Zahlung, Sendungsnummer, Versender, Notiz; beim Druckstatus `vorher` = Stand der Position), Einstellungen den Zähler `settings.rev` (`baseRev`; zählt nur Speichern im Admin, nicht Rechnungsnummern o. Ä.). Weicht er ab, antwortet der Server 409 „Inzwischen geändert – bitte neu laden“ — im Detail bzw. in der Speichern-Leiste steht dann „↻ Neu laden“, getippte Eingaben bleiben stehen (ein inzwischen anders gespeicherter Wert steht als Hinweis darunter). Statuswechsel prüft der Server immer, auch für Tabs von vor diesem Update ohne Stand: erlaubt sind vorwärts (auch übersprungen), Stornieren, „Storno aufheben“ (→ Neu) und „zurück auf Neu (Zahlung offen)“ aus „Bezahlt“, solange noch nichts gedruckt wird — ein alter Tab setzt so keinen Status mehr zurück (keine widersprüchlichen Kundenmails), auch nicht über den Druckstatus einer Position (ohne `vorher` kein Nachdruck aus „Gedruckt“ → 409). Kehrt ein Tab nach mehr als einer Minute in den Vordergrund zurück, lädt er selbst nach (ungespeicherte Einstellungen bleiben, im Detail auch Getipptes und eine begonnene Reklamation samt Art und Häkchen). Neues Admin-Passwort: zweimal eingeben. Test: `node tools/test-admin.mjs`
  - Druckwarteschlange, Kunden (je Konto: Daten als JSON exportieren — Gastbestellungen, Widerrufe und Mails, die nur über die Adresse zugeordnet sind, nur bei bestätigter Adresse; Konto löschen — Bestellungen bleiben ohne Kontobezug)
  - Filament-Farben: einpflegen/deaktivieren/löschen mit Farbwähler & Bestandsnotiz, Lieferzeit je Farbe und „Auf Anfrage“ — wirkt sofort auf die Farbauswahl im Konfigurator
  - Anfragen („Farbe anfragen“, „Individuelles Angebot“): Liste neueste oben, erledigt markieren, löschen (Zähler am Bereich)
  - Preise & Mengenrabatt-Stufen, Gutscheine (%- oder €-Codes, Mindestbestellwert, optional gültig bis / höchstens n Einlösungen), Aktionen. Gutschrift-Codes aus Reklamationen (`GH-XXXX-XXXX`, ältere `GS-XXXX-XXXX` bleiben gültig) sind **Guthaben**: einlösbar bis der Betrag aufgebraucht ist (Rest bleibt, stornierte Bestellungen geben ihn frei), immer ohne Mindestbestellwert und auch während einer Aktion — die Gutschein-Tabelle zeigt den Restwert, Mindestwert und „mit Aktion“ sind bei Guthaben nicht änderbar
  - Beim Speichern prüft der Server jedes Feld (400 mit deutscher Meldung, nichts wird übernommen): Beträge ≥ 0 mit höchstens zwei Nachkommastellen, Grundpreise > 0, Staffel unter 100 %, Währung EUR, Gutschein-Codes eindeutig (A–Z, 0–9, - _), Prozent bis 100, Farben mit Hex-Wert; E-Mail: Host ohne `smtp://`, Port 1–65535, Absender/Antwort/Admin-Adressen gültig (mehrere Admin-Adressen mit Komma), öffentliche Shop-Adresse als `https://…` ohne Pfad und Pflicht bei aktivem Versand. Ältere gespeicherte Preise mit drei Nachkommastellen rundet der Shop beim Start auf Cent
  - Mein Unternehmen (Anbieter, Steuer & Belege inkl. Wirtschafts-Identifikationsnummer `DE123456789-00001` als eigenes Feld, Bankverbindung, **Shop-Angaben** Lieferzeit/Liefergebiet, **Rechtstexte** Hoster/Serverstandort/AV-Vertrag/Mail-Versand je Server), PayPal, E-Mail, System (Passwort, Produktschalter, JSON-Backup) — alles in `data/settings.json` (nicht im Git)
- **Kundenkonten**: Registrierung/Login (scrypt-gehashte Passwörter, 8–200 Zeichen — ältere kürzere gelten weiter; Sessions in `data/`, höchstens 20 je Konto), Bestellhistorie mit Status & Rechnungen, Standard-Lieferadresse mit Checkout-Vorbefüllung. Name 2–80 Zeichen ohne `<` `>`, E-Mail wie beim Mailversand (höchstens 254 Zeichen, vor dem @ nur ASCII), Adresse nur Text (Straße 120, PLZ 10, Ort 80) — bestehende Konten bleiben unverändert. Unter „🔐 Passwort & Konto“: Passwort ändern (altes Passwort, höchstens 5 Wechsel je Stunde, beendet alle anderen Anmeldungen, Mail „Passwort geändert“ — je Adresse höchstens 3 am Tag, an eine unbestätigte nur 1), auf allen Geräten abmelden, Konto löschen (Bestellungen und Rechnungen bleiben wegen der Aufbewahrungspflicht, ohne Kontobezug). Mails an die Kontoadresse (Willkommen, Passwort vergessen/geändert, Bestätigungslink) übernehmen den Kontonamen nur, wenn er wie ein Name aussieht (Buchstaben, Bindestrich, Apostroph, bis 6 Wörter), sonst „Hallo!“ — kein fremder Text, keine Links
- **Mobil** (≤ 700 px): dieselbe Startseite wie am Desktop im neuen Design, einspaltig (siehe „Startseite“ und die Unterabschnitte
  „Startseite am Handy“): Kopf mit Menü-Blatt und Suche, Wischreihen, Bottom-Sheets, Gestalten-Leiste unten. Im Konfigurator die bewährte
  Handy-Bedienung: klebende 3D-Bühne + Reiter 01–04 statt Endlos-Scroll, Wischen zwischen den Reitern, angedockte Preisleiste mit Live-Preis
  & Warenkorb, Vollbild-3D, Toasts, Haptik (`app.js IS_PHONE`, `mobile.js`, `ss-handy-konfigurator.js` — lädt nur unter 701 px). Die frühere
  Handy-Startseite (3D-Formenwelt, Kataloge „Formen“/„Oberflächen“ mit Detailblättern, „Drei Schritte“, Pille) lädt nicht mehr.
  „Weiter: Oberfläche →“ wechselt den Reiter ohne eigenen Sprung und scrollt einmal absolut: Abschnittsanfang 12 px unter den Reitern, wie sie
  bei angedockter Bühne stehen (`--stage-h-stuck`; läuft das Andocken gerade, zählt der Zielwert des Übergangs) — dockt die Bühne beim Ziel
  gar nicht an (kleine Handys), unter Kopf + voller Bühne + Reitern. Handy quer unter 701 px: dieselbe Bedienung, nur kompakter (kleinere
  Bühne, einzeilige Reiter und Preisleiste). Vollbild-3D legt einen eigenen History-Eintrag an: Android-Zurück und Escape schließen es,
  ✕ nimmt den Eintrag wieder weg.
- **Preise auf der Startseite**: Beispielpreise stehen als „ab …“ — „Vasen ab …“ im Hero, in der Gestalten-Leiste am Handy und auf den Produktkarten. Gerechnet wird mit `pricing.js` `abPreis(produkt, muster?)`: günstigste tatsächlich bestellbare Variante (Normalgröße oder kleiner, also ohne Größenaufschlag; bestellbare Farbe mit dem niedrigsten Aufpreis, nicht „auf Anfrage“; ohne Gravur; mit Muster-Aufpreis und der Aktion, die der Warenkorb für diese Zeile rechnet; ohne Muster das Minimum über alle Muster). Streichpreis dazu nur nach § 11 PAngV: niedrigster Preis irgendeiner Variante dieses „ab“ in den 30 Tagen vor der Aktion (`node tools/test-referenzpreis.mjs`, Abschnitt 11). Den genauen Preis einer konkreten Gestaltung zeigen der Konfigurator und im Detailblatt die Zeile „So wie gezeigt: …“ (genau die Vase, die dessen Knopf öffnet). Kundenbegriff für Rippen, Wellen, Hammerschlag … ist durchgehend „Oberfläche“ (Startseite, Hero-Kapsel, Konfigurator-Reiter „02 Oberfläche“); Belege, Mails und Rechtstexte nennen das Positionsmerkmal weiter „Muster“
- **Preise in Seiten, die der Server schreibt** (`server.js`, seit 05.12.2026): `preisRegelStand(laufende = aktiveAktionen())` setzt
  `pricing.js` auf den Stand von `/api/pricing` und `/api/colors` (Preise, Produkte, laufende Aktionen, Serverzeit, Preis-Historie der
  30-Tage-Fenster, Farben samt „auf Anfrage“ aus `oeffentlicheFarben()` — dieselbe Funktion liefert `/api/colors`) und gibt ihn zurück. Danach
  rechnen `abPreis`, `referenzpreis`, `linePrice` und `versandText(stand)` im Server genau wie im Browser. Das muss synchron geschehen, ohne
  `await` dazwischen, denn der Stand ist Modulzustand und eine andere Anfrage könnte ihn sonst neu setzen. Nicht im Stand sind `shop`, `sets`
  und `kontakt`: den Steuerhinweis liefert `vaseDaten().ust`, Set-Rabatte rechnet nur `computeTotals`. `vaseDaten(e)` liefert für einen
  sichtbaren Galerie-Entwurf (1 Stück in seiner Farbe, wie die Karte) `{ item, farbe, preis, ref, aktionEnde, bestellbar, sperre, anfrage,
  lieferzeit, ust, versandText, versand }`, also dieselben Zahlen wie `/api/quote` und die Karte im Browser, und `null`, wenn der Entwurf nicht
  sichtbar ist. Nutzer: Startseite (Kerninfos im HTML, `startseiteWerte`), `/llms.txt` (`llmsDaten`), Produktseiten (`vasenPreis`). Test:
  `node tools/test-kasse.mjs` (Abschnitt 9 Golden-Test Bezugspreis und `/api/colors`; Abschnitt 10 `vaseDaten` als Auszug von `server.js` in
  einer VM gegen `/api/quote` und `pricing.js`, dazu „ab …“ nach `preisRegelStand()` wie im Browser).
- **PWA**: Manifest („formsam – Vasen selbst gestalten“), Service Worker (`public/sw.js`), Home-Screen-Icons mit dem formsam-Zeichen, Theme-Color der Startseite Weiß (kein Darkmode mehr). Kein Install-Banner — wer mag, legt die Seite selbst über das Browser-Menü auf den Home-Bildschirm.
  Service Worker: `/vendor`, `/fonts`, `/env`, `/img/gallery` cache-first (geänderte Dateien bekommen einen neuen Namen); `/img/studio`, `/img/brand`, `/img/icons` stale-while-revalidate (sofort aus dem Cache, im Hintergrund nachgefragt — ein unter gleichem Namen getauschtes Bild ist beim nächsten Aufruf da); CSS/JS network-first mit Kopie. Seitenaufrufe gehen immer ans Netz (ohne Zeitlimit); ohne Netz kommt die Offline-Seite „Du bist offline“ — auch für die Startseite (vorher eine gespeicherte Hülle mit endlosem „Lade 3D-Studio …“), im Design der Startseite (Jost, 2-px-Ecken, immer hell). **Bei Änderungen an `sw.js` `VERSION` erhöhen** (verwirft alte Caches; zuletzt `formsam-v7`: Handy im neuen Design — dieselben Styles und Module auf allen Breiten, neue Offline-Seite; davor `formsam-v6`: Deko-Zeichnungen `pampas.svg`/`zweige.svg` unter gleichem Namen neu — sonst käme beim ersten Besuch die alte Zeichnung zur neuen Lage; davor `formsam-v5`: Desktop-Startseite — neue Styles/Module, Jost, `/img/startseite/` stale-while-revalidate; davor `formsam-v4`: `/mitmachen` wie die übrigen Rechtsseiten network-first unter eigener Adresse, `/entwuerfe`, `/e/<id>` und `/von/<Kennung>` nur übers Netz)
- **Ohne WebGL** (abgeschaltete Hardwarebeschleunigung, alte Treiber, Suchmaschinen-Renderer): Inhalte, Preise, Warenkorb und Konto laden normal; die Bühne erklärt statt „Lade 3D-Studio …“, was fehlt (Hardwarebeschleunigung/aktueller Browser, Kontakt über das Impressum). Der Renderer wird abgesichert erzeugt, alles Zeichnende prüft ihn
- **Barrierefreiheit**: Auswahlknöpfe (Bereiche, Formen, Muster, Verlauf, Rand, Farben, Schriften, Stile, Szenen) melden ihren Zustand per `aria-pressed`; Symbolknöpfe (auch 🗑/−/+ im Warenkorb, dort mit der Position im Namen: „Eins mehr: Vase „Flasche““, bei gleich benannten Vasen samt Nummer), 3D-Fläche, Gravurfeld und Dialoge haben Namen (Kasse/Konto ergänzt `app.js` `initBedienhilfen`, nur wo das Markup nichts angibt); Fehler (Gravur, Design-Code, Anmeldung, Gutschein) und Fortschritt als Live-Region (eine alte Fehlermeldung im Anmelde-Dialog verschwindet beim Weitertippen); Nebentexte (`--ink-soft`) ≥ 4,5:1, Fehler- und Erfolgstext (Gutschein, Design-Code) im Dunkelmodus hell. Desktop: Ist „In den Warenkorb“ des Preisbereichs nicht ganz im Panel zu sehen, liegt unten im Panel eine kompakte Leiste (Preis, „/ Stück · zzgl. Versand“, In den Warenkorb, ≈ 70 px; `#cta-mini`, `app.js` `initPanelCta`) — außer der Preis steht ganz und der Kaufknopf mindestens zur Hälfte (samt Aufschrift) im Panel: Dann bleibt der Preisbereich wie abgenommen stehen, unten leicht angeschnitten. Solange die Leiste anliegt, ist der Preisbereich ausgeblendet (nie ein halber oder doppelter Preis über der Leiste; per Tastatur fokussiert erscheint er). Der Preisbereich selbst bleibt unverändert im Fluss; „↺ Zurücksetzen“ steht im Panel-Kopf neben „↗ Design-Code“, damit der Kopf zweizeilig bleibt. Bei 1440×900 stehen Preis und Kaufknopf damit in den Reitern Gravur und Farbe ganz da, im Reiter Form (Produkthinweis in 11 px, dreizeilig) ist der Kaufknopf unten angeschnitten, im Reiter Oberfläche liegt die Leiste an. Hinweise sowie Preis-, Versand- und Aufpreiszeilen im Panel mindestens 11 px; die kleinen Aufpreis-Marken an Muster-, Stil- und Farbknöpfen bleiben (abgenommene Optik), derselbe Betrag steht nach der Wahl in der Aufpreiszeile unter dem Preis
- **Kein Darkmode auf der Startseite** (seit der Handy-Fassung, alle Breiten hell; eine früher gespeicherte Wahl `ovju-theme` entfernt das Früh-Skript einmal). Die Rechtsseiten (`lib/legal.js`) folgen der Systemeinstellung
- **Druckbarkeits-Ampel**: analysiert live die Flächennormalen des Meshes (Überhangwinkel) — ✅/⚠️/🔶 direkt im Konfigurator; Querwellen werden serverseitig auf druckbare Wellenlängen/Tiefen geklemmt (`tools/check-printability.mjs` für Offline-Analysen)
- **Rechtliche Produkthinweise** aus einer Quelle (`lib/produkthinweise.js`): pflanzenbasiertes PLA (nicht spülmaschinenfest, nicht über 50 °C), Trockenblumen-Zweck, imprägniert/i. d. R. wasserfest ohne Gewähr, offene Muster (Voronoi) halten kein Wasser – nur mit Einsatz, keine Standfestigkeits-Zusage bei frei gestalteten Formen. Die Rechnung nimmt die Sätze von dort (Voronoi- und Formen-Satz mit den betroffenen Positionen; nur neue Rechnungen), der Kassenhinweis (`content.json → hinweise.checkout`) enthält sie wörtlich (`node tools/test-recht.mjs` prüft das); dazu Konfigurator, FAQ, Footer. In der Kasse bestätigt die Kundschaft Wasser/Standfestigkeit gesondert per Pflicht-Häkchen (§ 476 Abs. 1 S. 2 BGB): Zeitpunkt in `order.beschaffenheitBestaetigt`, Fassung des Wortlauts in `order.beschaffenheitFassung` (Text je Fassung in `lib/produkthinweise.js`), für Lampenschirme ein eigenes Häkchen (siehe [Lampenschirme](#lampenschirme-lampen)); darunter Links zu AGB, Widerrufsbelehrung und Datenschutz und der Hinweis, dass nach deinem Design gefertigte Vasen in der Regel vom Widerrufsrecht ausgenommen sind (wie FAQ und AGB § 10)
- Kein Build-Schritt, keine Runtime-Dependencies — alles lokal gevendort (Three.js, Schriften Fraunces/Inter unter `public/fonts`); keine externen Ressourcen

## Rechtsseiten

`/impressum`, `/datenschutz`, `/agb`, `/widerruf`, `/versand` und `/mitmachen` (jeweils auch mit `/` am Ende) rendert `lib/legal.js` bei jedem Aufruf
aus den gespeicherten Einstellungen: Anbieter, Kontakt, USt-IdNr. und Kleinunternehmer-Status (Mein Unternehmen), Lieferzeit und
Liefergebiet (Shop-Angaben), Hoster, Serverstandort, AV-Vertrag und Mail-Versand (Rechtstexte), Versandkosten (Preise), PayPal,
sobald es aktiv ist, und die öffentliche Shop-Adresse (✉️ E-Mail). Änderungen im Admin gelten also sofort, ohne Texte von Hand
anzupassen. Der Storefront-Footer verlinkt alle sechs Seiten. Fehlt `lib/legal.js`, antworten die Routen mit 503 und einer
Notseite (Anbieter + Kontakt). Mit der Bestellbestätigung gehen AGB und Widerrufsbelehrung als Anhang mit (dauerhafter
Datenträger) — als PDF aus der Druckfassung (`renderLegalPage(…, { forPdf: true })`), sonst als HTML; dort sind alle Links absolut.

- **Hoster je Server, kein stiller Standard:** `settings.legal` = `{ hoster, serverOrt, avVertrag, mailVersand, mailAnbieter }`.
  Ohne Hoster nennt die Datenschutzerklärung nur „einen Hosting-Anbieter“; den Satz zum Vertrag zur Auftragsverarbeitung gibt
  es nur mit Häkchen „AV-Vertrag … abgeschlossen“ (ein geänderter Hoster nimmt das Häkchen im Formular weg, ein geleerter auf
  dem Server). Fehlt etwas, warnen die Karte „Rechtstexte“ und die Admin-Übersicht. Beim Update gilt ein schon eingetragener
  Hoster einmalig als bestätigt, der Text ändert sich dort also nicht — außer beim früheren stillen Standard (IONOS, vom
  alten Code auf jedem Server gespeichert): dann ist das Häkchen aus, und Karte und Übersicht bitten um Prüfung je Server.
- **Mail-Versand:** `eigen` = eigener Mailserver auf demselben gemieteten Server (Postfächer, Spamprüfung, Protokolle und
  Sicherungen je 14 Tage), `anbieter` = E-Mail-Anbieter (Name optional, Auftragsverarbeitung). Bestandsinstallationen stehen
  auf `anbieter`; auf dem Produktivserver (Stalwart) „Eigener Mailserver“ wählen.
- **Widerrufsbelehrung** nach dem amtlichen Muster mit dem Baustein für die Pflicht zur Widerrufsfunktion (Gestaltungshinweis 3:
  „online unter <Adresse>/widerruf#widerrufen ausüben“ + Eingangsbestätigung auf dauerhaftem Datenträger); der Ausschluss
  (§ 312g Abs. 2 Nr. 1 BGB) steht getrennt unter dem Musterkasten. Ohne öffentliche Shop-Adresse warnt die Übersicht.
- **Datenschutz** nennt das Zugangs-Cookie `fs_zugang` des Wartungsmodus und die täglichen Sicherungen (14 Tage), dazu das
  Anfrageformular (Abschnitt `#anfrage`: Daten, Zweck, Art. 6 Abs. 1 lit. b/f DSGVO, Versand über den eingestellten Mailserver,
  Anfrageliste bis zur Erledigung, höchstens 12 Monate).
- **Mitmachen** (`/mitmachen`): Teilnahmebedingungen für Galerie und Empfehlungsprogramm, mit Sätzen, Haltefrist und Mindestbetrag aus
  den Einstellungen (bei ausgeschaltetem Programm mit Hinweis „pausiert“), PDF-fähig wie die übrigen Seiten. Die Datenschutzerklärung hat
  dazu die Abschnitte `#galerie` und `#empfehlung`. Ist der Druckdatei-Download aus, nennen AGB § 5 und Datenschutz ihn nicht.

Was vor dem Start noch zu erledigen ist (Anschrift, Telefon, AV-Verträge, Verpackungsregister …) und welche Annahmen in den
Texten stecken: [docs/rechtstexte.md](docs/rechtstexte.md) — keine Rechtsberatung.

## Widerrufsfunktion

Im Footer steht deutlich sichtbar **„Vertrag widerrufen“** → `/widerruf#widerrufen`. Dort führt der Knopf „Vertrag widerrufen“
zu einem kurzen Formular (Name, E-Mail, Bestellnummer optional, Nachricht optional) und über **„Widerruf bestätigen“** zu
`POST /api/widerruf`:

- Jeder Eingang bekommt eine Referenz `WR-YYMMDD-XXXX` und landet in `data/widerrufe.json` (Status offen/erledigt, Notiz).
- Die Kundin/der Kunde erhält sofort eine **Eingangsbestätigung** per E-Mail (Inhalt, Datum und Uhrzeit des Eingangs, Referenz);
  der Admin bekommt eine Benachrichtigung wie bei neuen Bestellungen.
- Passen Bestellnummer **und** E-Mail zu einer Bestellung, wird der Widerruf dort vermerkt (Historie). Die Antwort ist in jedem Fall
  gleich — sie verrät nichts über fremde Bestellungen. Bremse je IP (10 in 15 Minuten → 429). Eingangsbestätigungen nicht zugeordneter
  Widerrufe gehen höchstens 3-mal am Tag an dieselbe Adresse und 30-mal je Stunde insgesamt raus; darüber wird der Widerruf trotzdem
  gespeichert und dem Admin gemeldet (in der Übersicht mit „Eingangsbestätigung nicht per Mail verschickt“) — nur die Kundenmail entfällt.
  Zugeordnete Widerrufe zählen dort nicht mit und werden immer bestätigt (höchstens 5 Bestätigungen je Bestellung und Tag) — Spam ohne
  echte Bestellung kann echten Kundinnen die Eingangsbestätigung nicht nehmen.
- Admin → Übersicht zeigt offene Widerrufe (`GET /api/admin/widerrufe`, `POST /api/admin/widerruf-status`).

## Farben: Lieferzeit, „auf Anfrage“ und Anfragen

Je Filament-Farbe (Admin → 🎨 Farben, `settings.colors[]`) gibt es zwei Felder; Farben ohne sie (Bestand vor dem Update) haben die
allgemeine Lieferzeit und sind normal bestellbar — es ist nichts nachzutragen.

- **Lieferzeit** (`lieferzeit`): nur Werktage, Zahlen 1–120, z. B. „10–14 Werktage“ oder „7 Werktage“. Der Server speichert die
  Normalform (`10-14`, `10 bis 14` → „10–14 Werktage“, „7“ → „7 Werktage“); alles andere (Wochen, 0, „14–10“, Text) lehnt er mit 400 und
  deutscher Meldung ab. Leer = allgemeine Lieferzeit (Firma → Shop-Angaben). Regel an **einer** Stelle, `public/js/pricing.js`
  (`lieferzeitNorm`, `positionLieferzeit`, `bestellLieferzeit`, `anfrageFarbeVon`), die der Server mitbenutzt:
  - Position = Lieferzeit der Körperfarbe, bei Farbschrift die längere von Körper- und Schriftfarbe. Farbschrift heißt dabei dasselbe wie
    beim Farbschrift-Aufpreis (`mitFarbschrift`): Stil „Farbschrift“, Gravurtext mit sichtbaren Zeichen und Gravur beim Muster erlaubt —
    sonst zählt die Schriftfarbe weder für die Lieferzeit noch für die Sperre „auf Anfrage“.
  - Bestellung = die **längste** Lieferzeit ihrer Positionen (Vergleich nach der Obergrenze in Werktagen, bei Gleichstand der Untergrenze;
    die frei geschriebene allgemeine Lieferzeit wird dafür gelesen: „2–3 Wochen“ = 10–15 Werktage).
  - Konfigurator: Farbe-Reiter rechts in der Überschriftzeile („📦 Lieferzeit 10–14 Werktage“, eine Zeile — der Preisbereich verschiebt
    sich nicht; bestimmt die Schriftfarbe einer Farbschrift die Lieferzeit: „📦 10–14 Werktage (Schriftfarbe)“), Tooltip am Farbpunkt.
    Im Preisbereich selbst steht sie bewusst nicht: Er ist unten im Panel verankert und hat keine freie Zeile (der Hinweis neben dem
    Preis ist schon zweizeilig) — jede weitere Zeile schöbe Preis und Kaufknopf. Warenkorb: unten die Lieferzeit der Bestellung, bei
    verschiedenen Lieferzeiten zusätzlich je Position; Kasse („📦 Lieferzeit: …“ unter dem Gesamtbetrag) und Danke-Ansicht ebenso.
  - Die Kasse schickt die angezeigte Lieferzeit mit (`expectedLieferzeit`, wie `expectedTotal`). Wäre die der Bestellung länger (Farbe
    geändert, während die Kasse offen war), antworten `/api/checkout` und `/api/paypal/create` mit 409 `code: 'lieferzeit'`; die Kasse
    lädt Farben und Preise neu und zeigt die neue Lieferzeit. Kassen-Tabs von vor diesem Update schicken das Feld nicht — für sie gilt
    die allgemeine Lieferzeit als angezeigt (bei einer längeren: 409 mit Bitte ums Neuladen). Bei PayPal steht die Lieferzeit ab
    `/api/paypal/create` fest wie der Preis.
  - Die Bestellung speichert ihre Lieferzeit beim Anlegen (`order.lieferzeit`); Bestellbestätigung, Rechnung (Lieferzeit und
    voraussichtlicher Leistungsmonat) und „Erneut senden“ lesen sie dort (`lib/lieferfrist.js` `bestellLieferzeitText`). Ältere
    Bestellungen ohne das Feld: wie bisher die allgemeine Lieferzeit. Ausgestellte Belege bleiben unverändert.
  - Startseite (Trust-Zeile, „So geht’s“, FAQ) und das FAQ-JSON-LD auf `/faq` nennen die allgemeine Lieferzeit (`data-lieferzeit`, vor der
    Farbwahl) — braucht eine bestellbare Farbe länger, mit Einschränkung: „5–8 Werktage, einzelne Farben länger“, in knappen Kacheln
    (`data-lieferzeit="kurz"`, Handy) die Spanne „5–14 Werktage“ (`lieferzeitAllgemein`). Die FAQ sagt, dass eine eigene Lieferzeit an
    der Farbe steht. AGB § 7 und Versandseite enthalten die Regel, die Versandseite listet Farben mit abweichender Lieferzeit und Farben
    „auf Anfrage“ automatisch.
- **Auf Anfrage** (`aufAnfrage: true`): Die Farbe bleibt im Konfigurator sichtbar und wählbar (Zeichen „Anfrage“ am Farbpunkt, bei
  Schriftfarben „?“), zeigt „Lieferzeit auf Anfrage“, und alle Kaufknöpfe heißen „Farbe anfragen“ (öffnen das Anfrageformular). Gilt
  genauso für die Schriftfarbe einer Farbschrift. `/api/quote`, `/api/checkout` und `/api/paypal/create` lehnen solche Positionen mit 400
  ab (`farbSperre`, vor jedem PayPal-Aufruf); eine schon eingezogene PayPal-Zahlung (Preisgarantie) wird nicht nachträglich abgewiesen.
  Ältere Warenkörbe im Browser: Position „nur auf Anfrage“ mit Knopf „Farbe anfragen“, Kasse gesperrt. Listen und Design-Codes laden
  normal, „In den Warenkorb“ heißt dort „Farbe anfragen“. Ältere Shop-Tabs (vor dem Update) bieten die Farbe normal an — die Kasse lehnt
  sie dann mit Meldung ab. Inaktive Farben („Im Shop“ aus) bleiben wie bisher ausgeblendet.
- **Anfrageformular** (`public/js/anfrage.js`, ein Dialog für „Farbe anfragen“ und „Individuelles Angebot“): Name, E-Mail, Nachricht
  (vorausgefüllt; bei einer Schriftfarbe ist von der Schrift die Rede), bei Farben „Gib mir Bescheid, sobald die Farbe bestellbar ist“,
  das Design als Design-Code (abwählbar; aus Warenkorb und Listen der Code der Position). Ein neuer Design-Code entsteht erst beim
  Absenden und nur mit Häkchen — wer das Formular nur öffnet oder abbricht, speichert nichts auf dem Server (Datenschutzerklärung).
  Link zur Datenschutzerklärung, unsichtbares Fallen-Feld `website`. Aus Warenkorb und Listen öffnet der Dialog über ihnen (sie bleiben
  offen, der Fokus kehrt zum Knopf zurück).
  `POST /api/anfrage` prüft Anlass (`farbe` | `angebot`, `schrift: true` = Schriftfarbe), Name 2–80, E-Mail (wie in der Kasse),
  Nachricht 1–3000 Zeichen (Name und Nachricht ohne Steuer-, Bidi- und Null-Breiten-Zeichen wie die Kundendaten der Kasse; zu lang →
  400, nie still gekürzt) und die Farbe (muss es geben), bremst (5 je IP bzw. IPv6-/64, 10 je IPv6-/48, 50 insgesamt je Stunde) und
  schickt eine Meldung an die Admin-Adresse (`mail.adminTo`, sonst
  Firmen-E-Mail) mit Reply-To = Kundin und `Auto-Submitted`. **Bewusst keine Mail an die angegebene Adresse** (sonst ließe sich das
  Formular als Spam-Schleuder nutzen) — die Erfolgsmeldung sagt „Danke! Ich melde mich per E-Mail bei dir (von <Antwortadresse>)“
  (`mail.replyTo`, sonst Firmen-E-Mail; auch in `/api/pricing` → `kontakt.email`). Im Wartungsmodus gesperrt wie alle APIs.
  Gespeichert in `data/anfragen.json` (atomar, höchstens 1000, älter als 12 Monate → beim Start und täglich gelöscht); Admin → 💬 Anfragen
  (`GET /api/admin/anfragen`, `POST /api/admin/anfrage-status`, `POST /api/admin/anfrage-loeschen`). Die Meldung lässt sich im
  Versandprotokoll „Erneut“ senden, solange die Anfrage gespeichert ist. Die Datenauskunft eines Kontos enthält Anfragen derselben
  (bestätigten) Adresse.
- **Hinweis auf individuelle Angebote**: am Desktop als kurzer Link in der vorhandenen Zeile unter dem Kaufknopf („💬 Sonderwunsch?
  Individuelles Angebot“, der volle Satz „Sonderwunsch? Andere Größe, Stückzahl, Farbe oder eigene Form – frag mich nach einem
  individuellen Angebot.“ als Tooltip). Die Zeile bekommt dadurch nie eine Zeile mehr (der Preisbereich ist unten verankert): Ist das
  Panel schmal, steht nur „💬 Sonderwunsch?“, notfalls gar nichts (`app.js initAngebotKurz`, gemessen bei jeder Größenänderung).
  Auf Handy und Tablet steht der ganze Satz am Panel-Ende. Dazu ein FAQ-Eintrag und „Individuelles Angebot“ in der Fußzeile mit
  „oder schreib an <Adresse>“; jeder Link auf `#angebot` (z. B. `https://www.formsam.com/#angebot`) öffnet das Formular.
- Test: `node tools/test-anfrage.mjs`.

## Empfehlungsprogramm „Empfehlen & verdienen“

**Zwei Stufen** (seit 01.12.2026, Teilnahmebedingungen in der Fassung `2026-12-01`):
1. **Mitmachen** kann jedes Kundenkonto mit **bestätigter E-Mail-Adresse** (Konto-Dialog): Es bekommt Provision auf **eigene
   Galerie-Entwürfe**, die andere unverändert bestellen — aber **keinen** persönlichen Link und keinen Code.
2. **Freigeschaltet** durch den Inhaber (Admin → Kunden bzw. Admin → Empfehlungen): zusätzlich ein persönlicher Link `/?ref=CODE` und
   **derselbe Code für das Gutscheinfeld der Kasse** — wie ein Influencer-Code („MIA10“), mit einem **Rabatt für Bestellende** je Person
   (0–50 %, Vorgabe 0 = nur Zuordnung). Nur **nach Absprache** mit der Person freischalten. Link und Code gelten sofort; den
   Teilnahmebedingungen stimmt die Person im Konto zu, bevor sie sich etwas auszahlen lassen kann — **bis dahin sehen Bestellende statt
   ihres Anzeigenamens nur den Code** („Empfohlen über den Code MIA10“; `server.js empfehlerVon` gibt den Anzeigenamen erst mit
   `zustimmungAt` heraus).

Schalter **„Empfehlungslink für alle Teilnehmer“** (`settings.empfehlung.linkFuerAlle`, Vorgabe **aus**): an = jede Teilnahme bekommt
wieder einen Link wie früher (ohne Rabatt, sofern nicht freigeschaltet). Der Hauptschalter „Empfehlungsprogramm anbieten“ gilt für alles.
Regeln ohne Server-Zustand in `lib/empfehlung.js`, Server-Teil im Abschnitt „Empfehlungsprogramm“ von `server.js`, Shop
`public/js/empfehlung.js` (+ Kasse `public/js/cart.js`), Admin `public/js/admin/empfehlung.js` (+ Kunden in `admin.js`, Dialog `#dlg-partner`
in `admin.html`), Bedingungen auf `/mitmachen`. Tests: `node tools/test-empfehlung.mjs`, `node tools/test-mitmachen.mjs` (Galerie, Rollen),
`node tools/test-partner.mjs` (Freischaltung, Kasse, Migration auch mit beschädigten Daten, Bremse), `node tools/test-empfehlung-ui.mjs`
(Oberfläche, Gutscheinfeld der Kasse in einer VM).

- **Schalter und Sätze** (Admin → 🤝 Empfehlungen → Einstellungen, eigener Speichern-Knopf): `aktiv` (Vorgabe **aus**), `prozent`
  (Link/Code, Vorgabe 10), `prozentGalerie` (Galerie-Entwürfe, Vorgabe 10), `halteTage` (Vorgabe 30), `mindestAuszahlung` (Vorgabe 25 €),
  `linkFuerAlle` (Vorgabe aus). Je Teilnehmer ein eigener Satz (`user.empfehlung.prozent`, 0–50, gilt für Link/Code **und** Galerie — der
  Dialog sagt das). **Programm aus:** keine `?ref`-Verarbeitung, kein Code in der Kasse, kein Hinweis, keine neue Teilnahme, keine neuen
  Provisionen; Teilnahmen, Freischaltungen, Provisionen und Auszahlungen bleiben. Wer schon Provision oder Auszahlungen hat, sieht im Konto
  einen verkürzten Abschnitt (verdiente Provisionen bleiben auszahlbar, `/mitmachen` § 5). „Link für alle“ ausschalten nimmt nicht
  freigeschalteten Teilnehmenden den Link — der Admin meldet, wie viele betroffen sind, mit dem Hinweis, ihnen vorher per Mail Bescheid
  zu sagen (§ 10).
- **Teilnahme** (Konto-Dialog „🤝 Empfehlen & verdienen“): Anzeigename (2–30 Zeichen, wie der Kontoname, ohne Links, Web-/E-Mail-Adressen
  wie `@`, `www.`, `name.de`, `name . de`, `name(.)de` — Abkürzungen wie „Dr.Med“, „M.Sc.“, „St.Pauli“ gehen — und ohne „formsam“ am
  Wortanfang, auch getrennt („Form Sam“, „f.o.r.m.s.a.m“) oder mit Doppelgängern („f0rmsam“, kyrillisches о), eigene Meldung; „Uniformsammler“
  geht; der Admin kann ihn ändern) und Häkchen „Teilnahmebedingungen gelesen, mindestens 18“ (= Zustimmung, `zustimmungAt`). Jede Teilnahme
  hat intern einen Zufallscode (7 Zeichen, Alphabet der Design-Codes ohne I/L/O/0/1) als **Kennung** — er wirkt als Link/Code nur, wenn der
  Link erlaubt ist (freigeschaltet oder „Link für alle“), und dient sonst als Nachweis (Provisionen, Auszahlung nach dem Löschen des Kontos).
  „Teilnahme beenden“ beendet alles, auch eine Freischaltung (`partnerBeendet.von = 'selbst'`); wer wieder mitmacht, hat nur den Galerie-Teil.
- **Freischalten** (nur **Inhaber**): Admin → Kunden (Knopf „🤝 Freischalten“ bzw. Badge „🤝 Partner“ + „Ändern“ je Konto, Klick vor dem
  Zeilenklick; Rolle Admin sieht nur das Badge) oder Admin → Empfehlungen, Karte **„Person freischalten“** (Suche nach Name/E-Mail ab
  2 Zeichen, lädt die Kundenliste einmal frisch, höchstens 8 Treffer mit „✓ bestätigt“/„nimmt teil“/„freigeschaltet“; der Stand kommt aus
  der frischen Übersicht, nach dem Speichern also sofort „freigeschaltet · Ändern …“). Nur Konten mit bestätigter E-Mail-Adresse (sonst
  Knopf gesperrt bzw. 409 mit Grund), gesperrte erst entsperren (Kunden und Suche zeigen die Sperre vor der Freischaltung: „🤝 gesperrt“
  bzw. „gesperrt · freigeschaltet (ruht) · erst entsperren“). Dialog **`#dlg-partner`**: Konto-Zeile
  (E-Mail, Teilnahme, Zustimmung), Warnungen (unbestätigt, gesperrt, Wiederaufnahme nach eigenem Ende — „frag sie vorher“, frühere
  Freischaltung, Programm aus), **Code** (leer = zufällig bzw. der bisherige bleibt; Hinweis „4–20 Buchstaben/Ziffern … Kein voller Name:
  Der Code steht auf der Rechnung der Bestellenden“), **Anzeigename** (Vorgabe Alias bzw. Vorname), **Provision %** (leer = Standard, gilt
  für beides), **Rabatt für Besteller %** (0–50, Vorgabe 0; „Rabatt und Provision gehen beide von deinem Erlös ab“), **„mit Aktion
  kombinierbar“** (nur bei Rabatt > 0, Vorgabe aus), **„Mail an die Person senden“** (Vorgabe an; beim Ändern aus, bei neuem Code von selbst
  an). Fehler mit `feld` markieren das Feld. Danach zeigt der Dialog das **Ergebnis**: Link und Code zum Kopieren, Mailstatus („Mail an …
  ist unterwegs“ bzw. „E-Mail nicht verschickt (Versand ist aus) – gib Link und Code selbst weiter“), ggf. „Programm ist aus“ und ohne
  Zustimmung „Bestellende sehen statt „Mia“ nur den Code“. Ohne Teilnahme legt die Freischaltung sie an (Zustimmung offen); eine beendete
  lebt mit neuem Code wieder auf (Zustimmung neu).
  **Ändern** (Code, Rabatt, Satz, Aktion, Anzeigename; alter Code → `alteCodes`, gilt sofort nicht mehr — die Mail sagt das, ohne Mail
  erinnert der Hinweis „Der bisherige Code … gilt nicht mehr – gib der Person den neuen selbst weiter (§ 9)“), **„Freischaltung beenden“**
  (Rückfrage in der Zeile: „Link und Code gelten dann sofort nicht mehr … Galerie-Provisionen bleiben. Sag der Person Bescheid (§ 9)“ mit
  Haken **„Mail an die Person senden“** — Vorgabe an, bei Versand aus gesperrt; bei einem Link von vor dem 01.12.2026 zusätzlich „vorher per
  Mail Bescheid sagen (§ 10)“ — der Code kommt zu den alten, die Teilnahme bekommt eine neue Kennung; ging keine Mail hinaus, meldet der
  Admin „Sag der Person bitte selbst Bescheid …“), **„✉️ Mail senden“** (noch einmal), Sperren. Nach jeder dieser Aktionen lädt der Admin
  die Kundenliste neu (Badge in Admin → Kunden). Protokollzeilen nennen den Admin-Benutzer, `partner.von`/`geaendertVon` und `partnerBeendet.von` ebenso.
  Programm aus: Freischalten geht (vorbereiten), Mail erst über „Mail senden“, wenn es läuft.
- **Codes:** Normalform A–Z/0–9, Groß-/Kleinschreibung, Leerzeichen und Bindestriche zählen nie (`mia-10` = `MIA10`). Eigene Codes 4–20
  Zeichen, mindestens ein Buchstabe, nicht „GH…“/„GS…“ (Guthaben, Gutschriften), andere Zeichen → Fehler. Eindeutig über aktuelle und alte
  Codes aller Konten (`alteCodes`, höchstens 50), **alle Gutscheine und Guthaben in beide Richtungen** (Gutschein „MIA_10“ anlegen, wenn
  es MIA10 als Empfehlungscode gibt → 400; Freischalten mit einem Gutschein-Code → 409) und die Prüfsummen in
  `data/empfehlung-codes-alt.json` (`{ schluessel, hashes }`: HMAC-SHA-256 mit eigenem zufälligem Schlüssel — Codes gelöschter Konten und
  der Überlauf über 50 alte Codes; beschädigt → beiseite, Warnung, die Eindeutigkeit gilt dann nur über vorhandene Konten). Ein alter Code
  führt so nie zu jemand anderem. Anzeige: eigene Codes wie gespeichert („MIA10“), Zufallscodes „7DY-6VTW“; heutige 7-Zeichen-Codes und
  alte Links bleiben gültig.
- **Zuordnung über den Link:** `?ref=CODE` auf jeder Shop-Seite (alles, was `index.html` lädt; die serverseitigen Rechtsseiten werten
  `?ref` nicht aus) → `GET /api/empfehlung/<CODE>` (nur gültig, Anzeigename, `rabatt`, `mitAktion` — nie eine Konto-ID; eigener Code des
  angemeldeten Kontos zählt nicht) → localStorage `ovju-empfehlung` = `{ code, alias, at, geprueft, rabatt, mitAktion, quelle: 'link'|'code',
  rabattWeg? }` neben dem Warenkorb, höchstens 30 Tage; ein später geöffneter anderer Code ersetzt ihn, `?ref` verschwindet aus der Adresse.
  Antwortet die Prüfroute nicht (Bremse, Netz), merkt sich der Browser den Code **vorläufig** (ohne Rabatt) und prüft beim nächsten Aufruf
  nach; einen geprüften beim Laden höchstens **einmal am Tag** — einen Eintrag von vor den Partner-Codes (ohne `rabatt`) einmal sofort — und
  beim **Öffnen von Warenkorb oder Kasse**, wenn die letzte Prüfung **länger als 10 Minuten** her ist (Code geändert, Freischaltung beendet,
  gesperrt → vergessen, kein Rabattversprechen mehr). Beim Ankommen kurz „🤝 Empfohlen von <Anzeigename>“ bzw. ohne Anzeigenamen
  „🤝 Empfehlungscode MIA10“ (ohne Rabattversprechen; liegt ein Dialog darüber, erst nach dem Schließen). Teilen-Links der
  Galerie (`/e/<id>`, `/von/<Kennung>`, Galerie-API `ref`) tragen den Code **nur mit gültigem persönlichem Link** (Abschnitt Galerie).
  Warenkorb: mit Rabatt „🤝 Empfohlen von **Mia** – mit dem Code **MIA10** bekommst du in der Kasse 10 % Rabatt auf deine Vasen (nicht
  zusammen mit einer Aktion). entfernen“, sonst „– am Preis ändert das nichts. entfernen“. Spart eine laufende Aktion im Warenkorb etwas
  und ist der Code nicht kombinierbar (`cart.js renderCart` → `empfehlungAktionImKorb`): „… den Rabatt über den Code **MIA10** gibt es nicht
  zusammen mit der laufenden Aktion, die deinen Warenkorb schon günstiger macht.“ Ohne Anzeigenamen (Zustimmung offen) „🤝 Empfohlen über
  den Code **MIA10** – damit bekommst du …“.
- **Kasse** (Server = einzige Preisquelle: `computeTotals`, `/api/quote`, `/api/checkout`, PayPal-Kasse, `kasseHash`/`expectedTotal`): Ein
  Code im Gutscheinfeld, der kein Gutschein ist, wird als Partner-Code gesucht (Gutscheine gehen vor). **Rabatt > 0** → wie ein
  %-Gutschein durch denselben Zweig (gleiche Rundung, am Warenwert nach Set-Rabatt, kein Mindestwert, Versandfreigrenze vor dem Gutschein, **ein Code je Bestellung** —
  kein weiterer Gutschein und kein Guthaben dazu), `order.coupon = { code, type: 'percent', value, off, empfehlung: true }` + Zuordnung.
  **Rabatt 0** → nur Zuordnung, das Feld wird frei für einen Gutschein („Code „ANNA7“ übernommen – am Preis ändert er nichts“). **Aktion**
  nicht kombinierbar und sie spart in dieser Bestellung etwas → Meldung „Der Rabatt von „MIA10“ gilt nicht zusammen mit der Aktion „…“.“,
  das Feld wird frei, die Zuordnung bleibt. **Eigener Code** → kein Rabatt, keine Zuordnung: `/api/quote` erkennt ihn nur über das
  angemeldete Konto („„MIA10“ ist dein eigener Empfehlungscode …“, kein Orakel „Code ⇄ E-Mail“), Checkout und PayPal-create zusätzlich über
  die Mailbox (`mailKern`) mit neutraler Meldung (zählt in der Bremse). Die Kasse schickt `x-auth` an `/api/quote` und `/api/paypal/create`
  und setzt das Feld **immer auf den Code in der Form des Servers** (sonst hielte sie „mia-10“ für nicht eingelöst). Über den Link einer
  Person mit Rabatt gekommen → die Kasse setzt deren Code beim Öffnen **ins leere Feld** (nur ohne eingelösten Gutschein und nicht, wenn
  die Person ihn entfernt hat: `rabattWeg`); gilt er nicht mehr, nimmt die Kasse ihn heraus („ℹ️ Der Code „PAUL15“ gilt nicht mehr.“,
  Empfehlung vergessen; ohne Antwort des Shops still, er bleibt gemerkt). „✕ entfernen“ am Code, das Feld leeren oder den Code mit einem
  anderen **überschreiben** und diesen einlösen (`cart.js partnerUeberschrieben`): kein Wiedereinsetzen; über den Link gemerkt bleibt die
  Zuordnung, nur getippt ist sie mit weg. Setzt die Kasse einen getippten Code später von selbst wieder ein, bleibt seine Herkunft „code“. „entfernen“ an „Empfohlen von …“ nimmt einen
  eingelösten Partner-Code mit heraus (Ereignisse `ovju:gutschein`/`ovju:empfehlung-weg` zwischen `cart.js` und `empfehlung.js`). Vorrang
  der Zuordnung: Partner-Code im Feld vor gemerktem `?ref`; `order.empfehlung = { code, userId, quelle: 'code'|'link' }` (`empfehlungQuelle:
  'code'`, wenn ein Rabatt-0-Code getippt war). **Abschluss** prüft die Freischaltung nach (beendet, gesperrt, Programm aus — auch mit
  „Link für alle“) → 409 `gutschein`, Kasse storniert; per PayPal bezahlt → nie abgebrochen (Preisgarantie), Link-Provision nur bei
  gültigem Link. „Storno aufheben“ einer nie abgeschlossenen Kasse mit ungültig gewordenem Partner-Rabatt ist gesperrt. **Rechnung und
  Kundenmails** zeigen die Zeile wie einen Gutschein („Gutschein „MIA10“ −2,49 €“) — nie den Namen der empfehlenden Person.
- **Provision** beim **Abschluss** der Kasse (`/complete`, `provisionenFesthalten`), Satz, Grundlage und Haltefrist danach fest:
  `order.provisionen = [{ zeile, userId, code, art: 'link'|'galerie', prozent, basis, betrag, halteTage }]` (`code` = Code bzw. Kennung der
  Empfängerin beim Abschluss — Nachweis). Grundlage je Position: `line.line` (nach Aktion und Mengenrabatt) minus anteiliger **Rabatt**-Gutschein
  — auch der Rabatt eines Partner-Codes — (Rest des Rundens auf der letzten Position), nach dem Set-Rabatt der Position (`lines[].setOff`,
  siehe [Set-Preise](#desktop-startseite-designs-sets-suche-uhren-faq)), **ohne Versand, vor Guthaben**; bei Regelbesteuerung
  netto. Prozent-Rabatte (Gutscheine wie Partner-Codes) rechnet `computeTotals` in ganzen Cent und rundet kaufmännisch
  (`prozentAbzug`: 20,10 € × 5 % = 1,01 €, früher durch den Gleitkomma-Rest 1,00 €). Je Position höchstens eine Provision: `lines[].galerie.ownerUserId` eines aktiven Teilnehmers → „galerie“ (für **alle**
  Teilnehmenden), sonst „link“ an `order.empfehlung` — **nur bei gültigem persönlichem Link** beim Abschluss. Nie an den Besteller selbst.
  Beträge auf Cent, nie negativ, 0 € entfällt. Nie abgeschlossene Kassen bekommen keine Provision.
- **Status** (nie gespeichert, aus der Bestellung abgeleitet): **vorgemerkt** (abgeschlossen, noch nicht bezahlt oder nicht versendet) →
  **wartet** (bezahlt und versendet, die festgehaltene Haltefrist ab `shippedAt` bzw. dem ersten Status „versendet/abgeschlossen“) →
  **auszahlbar**; **entfällt** bei Storno oder wenn eine erledigte Gutschrift/Erstattung (Reklamation, kein Nachdruck) den Preis der Vasen
  deckt (nach Set-Rabatt und Gutschein, ohne Versand); eine Teilgutschrift mindert im Verhältnis. „Storno aufheben“ macht sie wieder gültig.
- **Konto** in drei Stufen: **nicht dabei** (Galerie-Satz, Satz „Persönliche Empfehlungslinks und -codes vergebe ich an ausgewählte
  Partnerinnen und Partner.“ bzw. mit „Link für alle“ der Link-Satz, Formular); **dabei ohne Link** (Provision auf Galerie-Entwürfe,
  Anzeigename, Werbe-Hinweis, Zahlen, Auszahlung, „Teilnahme beenden“ — kein Link, kein Code); **mit Link** (Link mit „Kopieren“/„Teilen“,
  „Dein Code: **MIA10** [Code kopieren]“ – auch zum Eintippen in der Kasse, Rabatt für Bestellende bzw. „Am Preis ändert dein Link bzw. Code
  nichts“, Provisionssatz, Werbe-Hinweis). **Sätze:** Sind Link- und Galerie-Satz gleich (Standard 10/10, ein eigener Satz gilt immer für
  beides), steht der Satz nur einmal („Du bekommst 10 % vom Preis der Vasen – für jede Bestellung über deinen Link oder Code ebenso wie für
  jede bestellte Vase deiner Galerie-Entwürfe …“), sonst beide — dieselbe Regel in Konto, Startseite, Freischaltungs-Mail, /mitmachen § 4
  und den Admin-Hinweisen („Standard 10 % für beides“; `lib/empfehlung.js gleicherSatz`/`provisionSatz`, im Browser `js/empfehlung.js`).
  Fehlt die **Zustimmung** (Freischaltung durch den Inhaber), steht oben ein Kasten „Ich habe dich als
  Partnerin bzw. Partner freigeschaltet – dein Link und dein Code gelten schon …“ mit Häkchen „Teilnahmebedingungen gelesen, mindestens 18“
  und „Zustimmen“ (`POST /api/auth/empfehlung/zustimmen`), im Kopf „· bitte bestätigen“; **„Auszahlung anfordern“ erst danach** (Server: 409
  `code: 'zustimmung'`). Der Kasten nennt bei gültigem Link „Bis dahin sehen Bestellende statt deines Anzeigenamens „Mia“ nur deinen
  Code.“; nach dem Ende der Teilnahme steht er nur noch, solange Provision offen ist (sonst nur „Wieder mitmachen?“). Beträge je Status (nie Daten der Besteller), Auszahlungen (mit Guthaben-Code). „Auszahlung anfordern“ ab
  `mindestAuszahlung`, immer der ganze verfügbare Betrag, höchstens eine offene Anforderung: als **Guthaben-Code** oder per **Überweisung**
  (IBAN mit Prüfziffer + Kontoinhaber) bzw. **PayPal** (E-Mail); die Art nur gegen eigene Schlüssel (`empf.auszahlungsArt`). Das Konto zeigt
  IBAN/PayPal-Adresse nur maskiert. Ist noch Provision offen, weist „Konto löschen“ darauf hin (mit „deinem Code“ bzw. ohne Link „deiner
  Kennung“ als Nachweis).
- **Mail bei Freischaltung** (`lib/mail-templates.js empfehlungFreigeschaltet`, Kind `empfehlung-partner`, Betreff „Dein persönlicher
  Empfehlungslink bei formsam“, beim Ändern „Deine Empfehlungsangaben bei formsam haben sich geändert“): Link, Code, Rabatt für Kunden (ggf.
  nicht mit Aktion), beide Sätze, Haltefrist, Mindestbetrag, Zustimmung im Konto (nur wenn offen), `/mitmachen`, Werbekennzeichnung, Knopf
  „Zu meinem Konto“; vor der Zustimmung „Sobald du zugestimmt hast, sehen Bestellende … „Empfohlen von Mia“ – bis dahin nur deinen Code.“,
  beim Code-Wechsel „Dein bisheriger Code „MIA10“ und Links damit gelten nicht mehr – bitte ersetze sie …“. Versand aus oder gescheitert →
  der Admin meldet es und zeigt Link und Code zum Weitergeben. **Mail beim Beenden** (`empfehlungFreischaltungBeendet`, Kind
  `empfehlung-partner-ende`, Betreff „Dein Empfehlungslink bei formsam gilt nicht mehr“): bisheriger Code, verdiente Provisionen und
  Galerie-Teil bleiben, mit „Link für alle“ der neue Link ohne Rabatt.
- **Auszahlungen** in `data/auszahlungen.json` (atomar, nacheinander; unlesbar → Startabbruch wie `users.json`): `[{ id 'AZ-JJMMTT-XXXX',
  userId, code, at, betrag, art, ziel?, zielMaskiert, kontoinhaber?, status: offen|ausgezahlt|abgelehnt, ausgezahltAt, ausgezahltArt, notiz,
  guthabenCode?, zielGeloeschtAt? }]`. Admin: „🎟️ Guthaben-Code erzeugen & senden“, „Ausgezahlt …“ (Überweisung/PayPal, Datum, Notiz),
  „Ablehnen …“ (Grund Pflicht), CSV (Spalte „Code“ = Code zum Zeitpunkt der Anforderung). **IBAN, Kontoinhaber und PayPal-Adresse löscht der
  Shop 30 Tage nach Auszahlung/Ablehnung**; Betrag, Datum und Empfänger bleiben. **„💶 Auszahlung …“** je Teilnehmer (`POST
  /api/admin/empfehlung/anlegen`): offene Auszahlung über höchstens den verfügbaren Betrag (Teilbetrag möglich) — für gesperrte Teilnehmer,
  gelöschte Konten oder ein beendetes Programm; ohne Zustimmung legt der Inhaber trotzdem an (Hinweis im Formular, Protokollzeile).
- **Admin → Empfehlungen** (Kopftext: Galerie-Provision für alle, Links und Codes nur nach Freischaltung): Einstellungen mit beiden Schaltern,
  Auszahlungen, Karte „Person freischalten“, **Teilnehmer**-Tabelle (Konto | Code & Link | Status | Rabatt / Satz | Bestellungen |
  Provisionen | Aktionen): Code bzw. „(Kennung)“, bei gültigem Link „Link kopieren“/„Code kopieren“; Badges „freigeschaltet“ („Link von vor dem
  01.12.2026“ beim Bestand), „nur Galerie“, „Link für alle“, „Zustimmung offen“, „✉️ Mail noch nicht verschickt“, „Freischaltung beendet am …“,
  „Link gilt gerade nicht“; Aktionen „🤝 Freischalten …“/„Ändern …“, „✉️ Mail senden“, „Freischaltung beenden“, Sperren, „💶 Auszahlung …“.
  **Bestell-Drawer** „🤝 Empfehlung“: „Über den Code MIA10 in der Kasse (Rabatt 10 %: −2,49 €) – Konto …“ bzw. „Über Link oder Teilen-Link
  von …“, dazu Satz, Grundlage, Betrag und Status je Position. Die Suche oben findet Bestellungen auch über den Empfehlungscode (auch
  „7DY-6VTW“).
- **Rollen** (siehe [Admin-Benutzer](#admin-benutzer-und-passkeys)): Einstellungen, Freischalten/Ändern/Beenden/Mail, eigene Sätze, Sperren,
  Auszahlungen und der CSV-Export nur **Inhaber** (`NUR_INHABER`: `…/einstellungen|anlegen|auszahlung|auszahlungen.csv|freischalten|
  freischaltung-ende|partner-mail`; Code, Rabatt, Aktion, Mail, Satz und Sperre in `…/teilnehmer` prüft die Route, 403 `code: 'rolle'`). Die
  Rolle **Admin** sieht alles zum Nachschauen (ohne diese Knöpfe, „🔒 Freischalten kann nur der Inhaber.“; IBAN/PayPal nur maskiert) und darf
  Anzeigenamen ändern.
- **Bestand und Migration** (Start, `empfehlungBestandPruefen` → `lib/empfehlung.js teilnahmeLaden`): Teilnahmen von vor den Partner-Links
  (Feld `partner` fehlt) mit **aktivem Link behalten ihn** — sie gelten als freigeschaltet mit Rabatt 0 (`partner.bestand: true`) und als
  zugestimmt (Zeitpunkt der Teilnahme); beendete und aktive **ohne gültigen Code** (hatten nie einen Link) bekommen `partner: null`.
  Kaputte Felder werden normalisiert: `partner` ohne gültiges `seit` und ohne `bestand` (etwa `{}`) → `null`, ein **Rabatt außerhalb
  0–50 → 0 %** (nie der Höchstwert; „mit Aktion kombinierbar“ gilt nur mit Rabatt), je mit Warnung im Protokoll; eine Teilnahme, die kein einfaches Objekt ist (Liste, Text), wird mit
  Warnung `null` (`server.js teilnahmeVon` schließt sie überall aus — sonst ginge eine Freischaltung darauf beim Speichern verloren); der
  Überlauf alter Codes geht als Prüfsumme in die Datei; idempotent (neue Teilnahmen schreiben `partner: null` ausdrücklich). Protokoll „🤝 Empfehlungsprogramm: N
  Teilnahme(n) von vor den Partner-Links übernommen – ihr Link bleibt (freigeschaltet, Rabatt 0 %)“. Ältere Bestellungen ohne `quelle` gelten
  als „Link“; ältere Kassen-Tabs schicken kein `x-auth` an `/api/quote` (der Checkout prüft trotzdem); ein alter Shop-Tab merkt sich kurze
  Codes wie „MIA10“ erst nach dem Neuladen.
- **Gelöschte Konten:** Provisionen und Auszahlungen behalten die Konto-ID; solange noch etwas offen ist, zeigt Admin → Empfehlungen sie als
  Zeile „Konto gelöscht“ mit dem Code aus der Provision. Codes des Kontos (aktuell und alte) kommen als Prüfsumme in
  `data/empfehlung-codes-alt.json`. War die Teilnahme gesperrt, vermerkt der Shop das ohne Kontodaten in `data/empfehlung-sperren.json`.
- **Datenauskunft** (`/api/admin/user-export`): Bestellungen der Bestellerin enthalten von der Empfehlung nur `{ code }` (dazu den
  Gutschein-Code eines Partner-Rabatts) — keine Konto-ID, keine `provisionen`, Galerie-Positionen ohne `ownerUserId`. Die Auskunft einer
  Partnerin enthält ihre Teilnahme samt Freischaltung **ohne** `partner.von`/`geaendertVon` und `partnerBeendet.von` (Name der Mitarbeitenden),
  Auszahlungen und Summen. IBAN bzw. PayPal-Adresse nur, wenn der **Inhaber** sie herunterlädt.
- **Startseite** „Mit formsam Geld verdienen“ (`#geld-verdienen`, nach den Entwürfen, vor der Story, Handy und Desktop): `index.html`
  enthält die **Entwürfe-Fassung** (Satz aus `/api/pricing` → `empfehlungSaetze`: „10 % vom Preis jeder bestellten Vase deiner Entwürfe – ohne
  Versand. Persönliche Empfehlungslinks vergebe ich an ausgewählte Partnerinnen und Partner.“; Schritte „Konto anlegen und mitmachen“,
  „Entwurf einreichen“, „Bei Bestellungen Anteil bekommen“; Fuß „Für Bestellungen deiner Entwürfe ändert sich am Preis nichts …“ mit „als
  Werbung“, `/mitmachen`, „Zum Konto“). Mit „Link für alle“ setzt `empfehlung.js geldAbschnitt` vor dem Einblenden die Link-Fassung ein (beide
  Sätze, „Entwurf einreichen oder Link teilen“, Fuß ohne Preis-Satz). Sichtbar nur bei laufendem Programm (sonst `hidden`, nichts verschiebt
  sich — Desktop und Handy ohne Programm pixelgleich zu vorher). Bei gleichen Sätzen nennt die Link-Fassung den Satz einmal: „**10 %**
  Provision – auf deine Entwürfe und auf alles, was über deinen Link bestellt wird. Vom Preis der Vasen, ohne Versand.“
- **Recht:** `/mitmachen` (Teilnahmebedingungen Fassung 2026-12-01, **eine Textfassung für beide Stellungen von „Link für alle“** — der
  Schalter ändert nur den Hinweis zum aktuellen Stand in § 1: Galerie für alle, Link/Code nach Freischaltung „nach Absprache“ oder ohne
  Rabatt, solange Links für alle gelten, Link und Code im Konto und „in der Regel“ per E-Mail, Anzeigename erst nach der Zustimmung, Rabatt für
  Bestellende, Code auf der Rechnung (enthält er den Vornamen, ist er dort zu lesen — auf Wunsch ein anderer), Zustimmung im Konto,
  Werbekennzeichnung, Portale-Verbot, § 5 „Code bzw. Kennung“, § 9 „ich sage dir Bescheid, in der Regel per E-Mail“),
  Datenschutzerklärung `#empfehlung` (Freischaltung nur nach Absprache, Anzeigename erst nach der Zustimmung, Rechtsgrundlage davor lit. b
  vorvertraglich, hilfsweise lit. f mit Widerspruch, Code in der Kasse, erneute Prüfung beim Öffnen von Warenkorb/Kasse, Rabatt im Browser,
  Mail bei Freischaltung und Nachricht beim Beenden, Prüfsumme, Rechtsgrundlagen) und `#galerie`, Stand 01.12.2026. AGB unverändert.
  Offene Punkte (AGB § 14 und Partner-Codes, § 10 bei Bestand-Freischaltungen, Rabatt-Werbung, Freischaltung vor der Zustimmung, eine
  Textfassung, „Bescheid sagen“): [docs/rechtstexte.md](docs/rechtstexte.md).

### Druckdatei-Download abschaltbar

Admin → System → „Druckdatei-Download für Kunden erlauben“ (`settings.shop.stlDownload`, Vorgabe an = bisheriges Verhalten; `/api/pricing`
→ `stlDownload`). **Aus:** „⬇ STL/3MF“ im Konfigurator (`#btn-download`) und der Download-Knopf der Handy-Leiste (`#mb-download`) sind weg
(`<body class="stl-aus">`), ein Klick löst nichts mehr aus, der Hinweis „STL-Download … inklusive“ verschwindet, der Satz unter dem
Kaufknopf wird gegen einen gleich langen getauscht (Preis und Kaufknopf bleiben, wo sie sind), ebenso der Satz zur 3MF-Datei unter der
Schriftfarbe (`.stl-an`/`.stl-aus`), die Handy-FAQ nennt keinen Download,
AGB § 5 und Datenschutzerklärung ebenso. `/orders/<ID>/*.stl|3mf` liefert Druckdateien dann nur noch mit Admin-Anmeldung (der Admin lädt
sie mit dem Admin-Kopf); Beleg-Links bleiben. Seit 04.12.2026 lädt die Kasse ohnehin keine Druckdateien mehr hoch (das betrifft nur Altbestand).
**Ehrliche Grenze:** Der Browser berechnet das 3D-Modell selbst — wer die Seite technisch
untersucht, kann es auch ohne Knopf aus dem Browser holen. Eine vollständige Sperre ist deshalb nicht möglich; der Schalter nimmt nur
die offizielle Funktion weg. Ältere, schon offene Shop-Tabs zeigen den Knopf bis zum Neuladen.

## Entwürfe zum Nachbestellen (Galerie)

Eigener Bereich auf der Startseite direkt nach der Foto-Galerie „Zuhause bei formsam“ (`#entwuerfe`, `public/js/galerie.js`), Sprungadresse
**`/entwuerfe`** (liefert die Startseite und springt zum Bereich; `/entwuerfe/` → 301). In der Kopfzeile steht bewusst kein weiterer Eintrag —
er verschöbe die abgenommene Navigation (bis 1100 px blendet sie schon die letzten zwei Links aus); stattdessen „Entwürfe zum Nachbestellen“ in der
Fußzeile („Direkt hin“), ein Hinweis direkt unter dem Konfigurator („💡 Lieber etwas Fertiges? …“ — am Desktop im unteren Innenabstand des
Abschnitts, er nimmt keinen Platz ein) und im Design-Code-Dialog der Knopf „🖼️ In der Galerie zeigen“. Beide Links erscheinen erst, wenn es
Entwürfe gibt, und springen auf der Seite (kein Neuladen des 3D-Studios). Der Sprung (auch bei `/entwuerfe` und `/?entwurf=<id>`) geht sofort
und führt einige Sekunden nach, solange darüber noch Inhalt nachlädt — bis man selbst scrollt. Preis und Kaufknopf im Panel bleiben, wo sie
sind (nachgemessen bei 1280×720 und 1440×900 in allen vier Reitern).

- **Ersteller-Seiten:** Jedes Konto mit eingereichtem Entwurf bekommt eine zufällige öffentliche Kennung (`user.erstellerKennung`, 8 Zeichen
  wie die Eintrag-IDs; Bestand: beim Start nachgeholt) — nie die Konto-ID oder E-Mail. `/von/<Kennung>` ist eine Vorschau-Seite wie `/e/<id>`
  („Entwürfe von <Anzeigename> | formsam“, Bild des neuesten Entwurfs, noindex) und leitet auf `/?von=<Kennung>` (mit `&ref=`, nur wenn
  der persönliche Link der Person gilt — siehe Empfehlungsprogramm); dort zeigt der Bereich nur die freigegebenen Entwürfe dieser Person („Entwürfe von …“, Teilen, „Alle Entwürfe
  zeigen“). Name = Anzeigename des neuesten freigegebenen Entwurfs; ohne freigegebenen Entwurf → 404. Jede Karte eines Kundenentwurfs hat
  „Mehr von <Anzeigename> →“ (filtert auf der Seite, ohne Neuladen), ebenso der Detail-Dialog; im Konto steht unter „Meine Entwürfe“ „Deine
  Seite“ mit Teilen. Die Freigabe-Mail nennt sie. API: `GET /api/galerie?ersteller=<Kennung>` → zusätzlich `ersteller: { kennung, name,
  anzahl, ref?, eigene }`, unbekannt → 404. Der Anzeigename beim Einreichen durchläuft zusätzlich die Prüfung des Empfehlungsprogramms
  (kein „formsam“, keine Web-/E-Mail-Adressen).
- **Karten** (Desktop 4 bzw. 3/2 Spalten, Handy als Wischreihe): Bild, Titel, „von <Anzeigename>“ bzw. „formsam-Entwurf“, Form · Muster ·
  Höhe, genauer Preis für ein Stück (ohne „ab“, die Gestaltung steht fest) über `public/js/pricing.js` (während einer Aktion mit dem
  niedrigsten Preis der letzten 30 Tage, sichtbar als „Niedrigster Preis der letzten 30 Tage: …“),
  „zzgl. Versand“, Herz (Zahl erst ab einem Herz, keine „0“), Teilen (Symbol `#ss-i-teilen` wie das Teilen-Zeichen von iOS — Kasten oben offen, Pfeil nach oben; seit
  01.12.2026 statt „↗“, ebenso „Teilen“ im Detail, auf der Ersteller-Seite, im Konto, beim Empfehlungslink und bei den Listen;
  `designcode.js TEILEN_ICON`, `style.css .teilen-i`; „↗ Design-Code“ bleibt), „x-mal bestellt“, Knöpfe „In den Warenkorb“ (genau dieser Entwurf: Form, Farbe, Gravur — bei
  einer Farbe „auf Anfrage“ heißt er „Farbe anfragen“, ohne verfügbare Farbe ist er gesperrt) und „Anpassen“ (öffnet den Entwurf im
  Konfigurator wie einen Design-Code). Klick aufs Bild öffnet den Entwurf groß (`#ew-modal`, mit allen Merkmalen wie im Warenkorb); der Bildknopf nennt
  „KI-Inszenierung“/„Empfohlen“ im Namen.
  Sortierung „Beliebt“ (hervorgehobene zuerst, untereinander nach „Reihenfolge“; dann Herzen, dann Bestellungen) und „Neu“ (Freigabe);
  12 je Abruf, „Mehr zeigen“. **Eingeklappt** (seit 01.12.2026, Julian: „nur ein paar zeigen und dann Fläche zum Ausklappen“): zuerst nur
  eine Reihe (Desktop 4, Laptop 3), bei zwei Spalten zwei Reihen (Handy, Tablet: 4), bei einer Spalte zwei Karten — die Spaltenzahl steht
  als `--ew-spalten` am Raster (`startseite-designs.css`). Darunter die nächste Reihe angeschnitten (150 px, am Handy 110 px) mit Verlauf in
  den Grund (`.ew-vorschau`, `inert`) und „Alle n Entwürfe zeigen ⌄“ über die ganze Breite (`#ew-auf`, `aria-expanded`, `aria-controls`).
  Aufklappen lädt erst die fehlenden Seiten nach (je 24, bis 96 Entwürfe — der Knopf verspricht alle; darüber heißt er „Weitere Entwürfe
  zeigen“) und zeigt sie dann an Ort und Stelle, der Fokus geht auf die erste neue; danach blättert „Mehr zeigen (n)“ wie bisher.
  Aufgeklappt bleibt es für den Besuch (auch nach „Neu“/„Beliebt“). Nicht eingeklappt: Ersteller-Seiten (`/von/…`, „Mehr von …“, „Deine
  Entwürfe“), nach „Alle Entwürfe zeigen“ dort, mit `/?entwurf=<id>` (der geteilte Entwurf steht nach dem Schließen im Raster) und wenn es
  nicht mehr Entwürfe gibt (`galerie.js klappe`/`aufklappen`). Bilder der Formenwelt tragen wie überall die Marke „KI-Inszenierung“; lädt ein Bild nicht, steht das
  formsam-Zeichen in der Farbe der Vase da.
- **Bilder:** Jeder Eintrag zeigt entweder ein gewähltes Bild (Formenkarte, Foto der Foto-Galerie) oder sein **eigenes Bild**
  (`data/galerie-bilder/<ID>.jpg`, `GET /api/galerie/<id>/bild?v=…`; freigegeben öffentlich, höchstens 1 Stunde zwischengespeichert —
  wartend, abgelehnt oder versteckt nur mit `&s=<Bildschlüssel>` aus Konto bzw. Admin, sonst 404; beim Verstecken oder Ablehnen eines
  freigegebenen Eintrags wird der Schlüssel neu gewürfelt, eine früher geteilte Bildadresse liefert dann nichts mehr). Das eigene Bild rendert der Browser beim Einreichen (640 × 640 px,
  ganze Vase gerahmt wie bei den Szenenbildern, heller Studio-Grund — unabhängig von Kamera, Zoom und Dunkelmodus); fehlt es, kopiert der
  Server das Vorschaubild des Codes. Es hängt fest am Eintrag: das Vorschaubild des Codes (`/api/design/<CODE>/thumb`, ohne Anmeldung
  hochladbar, erstes gilt) zeigt die Galerie nie direkt, ein späteres Entfernen/Neubelegen dort ändert nichts. Ohne Bild lässt sich ein
  Eintrag nicht freigeben (Admin: „⚠️ kein Bild“, unter „Bearbeiten“ ein Bild wählen oder „Vorschaubild des Design-Codes übernehmen“ —
  eine Kopie). Die Teilen-Seite nennt Breite, Höhe und Typ des Bildes (`og:image:width/height/type`).
- **Startbestand:** Fehlt `data/galerie.json` (oder ist sie leer), legt der Start die neun Entwürfe der Formenwelt
  (`public/js/studio-designs.js`) als freigegebene formsam-Entwürfe an — mit den Formenkarten (700-px-Fassung) als Bild und Design-Codes,
  die der Konfigurator genauso erzeugt (vollständige Konfiguration samt Standardwerten und Schriftfarbe). Eine Farbe, die es nicht gibt,
  überspringt den Entwurf. Eine leere Liste `[]` (alles gelöscht) bleibt leer; eine beschädigte Datei wird als `galerie.json.defekt-<Zeit>`
  beiseitegelegt, der Shop läuft ohne Galerie weiter (für Bestellungen ist sie nicht nötig).
- **Einreichen** (nur angemeldet mit bestätigter E-Mail-Adresse): Konfigurator → „↗ Design-Code“ → „In der Galerie zeigen“ → Titel (2–60),
  Beschreibung (optional, ≤ 200), Anzeigename (2–30, Vorgabe Vorname), Pflicht-Häkchen „Teilnahmebedingungen (/mitmachen) gelesen und
  einverstanden, dass formsam diesen Entwurf mit Titel, Anzeigenamen und allen Merkmalen – auch einer Gravur – öffentlich zeigt und auf
  Bestellung druckt. Es ist mein eigener Entwurf.“ (Wortlaut = `lib/galerie.js` `EINWILLIGUNG_TEXT`, gespeichert werden Zeitpunkt
  `einverstandenAt` und Fassung `einverstandenFassung`), Hinweis auf „Empfehlen & verdienen“ für Provisionen. Hat der Entwurf eine Gravur,
  zeigt der Dialog sie mit dem Hinweis, dass sie öffentlich wird und mitbestellt wird (nur allgemeine Texte – keine Namen, Datumsangaben,
  Kontaktangaben, Werbung oder Botschaften an bestimmte Personen, wie /mitmachen § 7); Admin-Mail und Moderation nennen sie ebenfalls.
  Der Browser speichert das Design als Code (wie bei Listen) und schickt das Bild mit; `POST /api/galerie/einreichen` (≤ 640 KB) prüft die
  Konfiguration wie neue Design-Codes (nur Vasen, aktive Farbe), die Texte (ohne Steuer-/Format-Zeichen, ohne `< >` und Links) und das Bild
  (JPEG, quadratisch, 200–1600 px, ≤ 400 KB). Status „wartet“; der Shop bekommt eine Mail (`admin-galerie`, Reply-To Kundin).
  **Ein Design steht höchstens einmal in der Galerie** (Vergleich wie bei der Bestellung, abgelehnte zählen nicht): eigene Doppelung →
  „schon eingereicht“, ein fremder oder ein formsam-Entwurf → „Zeigen kannst du nur eigene Entwürfe“ (mit Titel nur, wenn er öffentlich
  ist). So lässt sich kein fremdes Design als eigenes zeigen und dafür Provision kassieren; eine abgewandelte Kopie fängt die Moderation.
- **Konto** → „🖼️ Meine Entwürfe in der Galerie“: Status (wartet/freigegeben/abgelehnt bzw. versteckt mit Grund), Herzen, „bestellt“, Teilen,
  Ansehen, „Zurückziehen“ (löscht den Eintrag samt Herzen; Bestellungen bleiben). Konto löschen entfernt auch die Einträge und Herzen des
  Kontos; die Datenauskunft (Admin → Kunden) enthält sie. Einträge und Herzen von Konten, die es nicht mehr gibt (z. B. während eines
  Rückwegs auf eine ältere Fassung gelöscht), entfernt der Start (`galerieWaisenEntfernen`, Protokollzeile „… gelöschter Konten entfernt“).
- **Moderation** (Admin → 🌟 Galerie-Entwürfe, Zähler = wartende): Filter nach Status, Freigeben (Mail an die Konto-Adresse, einmal; nur
  mit Bild und nur, wenn dieselbe Vase nicht schon freigegeben ist → 409), Ablehnen mit Grund (Mail mit Grund), Verstecken/Wieder zeigen,
  Hervorheben, Bearbeiten (Titel, Beschreibung, Anzeigename, Reihenfolge, Bild: eigenes Bild, Kopie des Vorschaubilds des Codes, eine
  Formenkarte oder ein Foto der Foto-Galerie), Löschen, „Entwurf von formsam anlegen“ per Design-Code (Bild: gewählt oder Kopie des
  Vorschaubilds; ein Design, das schon in der Galerie steht → 400). Jede Karte zeigt die Merkmale (Form · Oberfläche · Höhe · Farbe) zum
  Abgleich mit dem Bild (bei Kundenbildern mit dem Hinweis, dass es aus dem Browser der Einreicherin stammt), eine Gravur („wird öffentlich
  gezeigt und mitbestellt“; bei wartenden Entwürfen hervorgehoben mit „vor der Freigabe prüfen: nur allgemeine Texte …“), „⚠️ kein Bild“, „⚠️ Gleicher Entwurf wie …“ (dieselbe Vase) und „⚠️ Gleiche Form wie …, nur in anderer Farbe“
  (`galerie-regel.js formSig` — ein bloß umgefärbter fremder oder formsam-Entwurf ist kein eigener). Einem freigegebenen Eintrag lässt sich
  das Bild nicht nehmen (Speichern ohne Bild → 400, die Option „— noch kein Bild —“ fehlt dann). Moderation steht für **beide Rollen** offen;
  Protokollzeilen nennen den Admin-Benutzer („Eintrag … von „Name“ freigegeben“). Welche Entwürfe erscheinen, entscheidest du frei
  (/mitmachen § 7, kein Anspruch auf Veröffentlichung). **Ablehnen, Verstecken und Löschen** eines Kunden-Entwurfs nur mit Grund (Formular
  an der Karte; der Server verlangt `grund` ebenso, sonst 400 mit `feld: 'grund'`): Die Mail `galerieEntscheidung` (abgelehnt / versteckt /
  entfernt — eine noch wartende gelöschte Einreichung bekommt die Ablehnungs-Mail, eine schon abgelehnte keine zweite) nennt nach
  Art. 17 Abs. 3 DSA, was eingeschränkt ist, den Grund, die Grundlage (§ 7 der Teilnahmebedingungen mit Link), dass du selbst entschieden
  hast, und den Rechtsbehelf (Antwort auf die Mail, Weg zu den Gerichten); das Konto zeigt den Grund auch bei „versteckt“. formsam-Entwürfe
  versteckt bzw. löscht der Admin ohne Grund. **Melden:** Im Detail jedes Entwurfs steht „Inhalt melden“ (Art. 16 DSA) — eine E-Mail an die
  Adresse aus dem Impressum (`/api/pricing → anbieter.email`) mit Entwurfs-Adresse, Platz für Begründung, Name und E-Mail-Adresse und der
  Erklärung „in gutem Glauben“; das Impressum nennt die Kontaktstelle nach Art. 11/12 DSA (`#dsa`), § 7 den Meldeweg.
  Mails (`lib/mail-templates.js` `adminGalerieEintrag`, `galerieEntscheidung`) kommen über die Warteschlange mit `Auto-Submitted`; im
  Betreff der Kundenmail steht kein eingegebener Text.
- **Herzen:** nur angemeldet (sonst öffnet sich die Anmeldung mit Hinweis) und mit bestätigter E-Mail-Adresse (sonst 403 mit Hinweis —
  Wegwerf-Konten sollen „Beliebt“ nicht bestimmen; Zurücknehmen geht immer), je Konto eines je Eintrag (`{ an: true|false }`, ohne Angabe
  umschalten), nicht für den eigenen Entwurf. Gespeichert wird nur die Konto-ID je Eintrag (`data/galerie-likes.json`), keine IP;
  öffentlich ist nur die Zahl.
- **Teilen:** `/e/<id>` ist eine kleine Seite nur für die Vorschau in Messengern und sozialen Netzwerken — `og:title` „<Titel> – Vase von
  <Anzeigename> | formsam“, `og:description`, `og:image` (absolute Adresse des Bildes aus der öffentlichen Shop-Adresse), `twitter:card`
  `summary_large_image`, Canonical, `noindex`, Schutz-Kopfzeilen — und leitet sofort auf `/?entwurf=<id>` weiter (Bereich mit geöffnetem
  Entwurf), mit `&ref=<CODE>` nur, wenn der Ersteller einen **gültigen persönlichen Link** hat (freigeschaltet bzw. „Link für alle“; Codes
  4–20 Zeichen, `lib/galerie.js REF_RE`) — sonst ohne Code (ein gültiger `?ref` an `/e/<id>` selbst geht vor; ein ungültiger zählt in der
  Bremse gegen Code-Raten, ist sie erreicht, wird `?ref` gar nicht mehr geprüft). „Teilen“ nutzt die Web-Share-Funktion des
  Geräts, sonst wird der Link kopiert. Die Galerie-Provision läuft unabhängig davon über die Bestellposition (unten).
- **Bestellung:** Warenkorb-Zeilen aus der Galerie tragen `galerieId` (auch nach „Anpassen“, solange das Design unverändert ist). Der
  Server übernimmt sie nie blind: `handleCheckout` setzt `lines[].galerie = { id, ownerUserId }` (`null` = formsam-Entwurf) nur, wenn der
  Eintrag freigegeben ist **und** die Position genau seiner Vase entspricht (`public/js/galerie-regel.js` `galerieSig`, gemeinsam mit dem
  Browser: gleiche Konfiguration samt Farbe wie der Design-Code; Angaben ohne Wirkung auf die Vase — Gravur-Einstellungen ohne Text,
  Schriftfarbe ohne Farbschrift, eigene Silhouette bei fester Form — zählen nicht). **„x-mal bestellt“** (öffentlich, Sortierung „Beliebt“)
  zählt je Eintrag die Bestellungen, die abgeschlossen, bezahlt (bzw. ohne Zahlbetrag) und nicht storniert sind — nicht die des Erstellers
  selbst (gleiches Konto oder gleiche E-Mail-Adresse), je Bestellung einmal. Nachgeführt bei jedem Schreiben einer Bestellung (Zahlung
  verbucht, Storno, Storno aufgehoben), beim Start aus allen Bestellungen neu gezählt. Die Provision dazu rechnet das Empfehlungsprogramm.
- **Schnittstellen:** `GET /api/galerie?sort=beliebt|neu&von=&anzahl=` (≤ 24; öffentliche Felder: `id, code, titel, beschreibung, von,
  kuratiert, hervorgehoben, likes, bestellt, bild, ki, freigegebenAt, config`, angemeldet zusätzlich `geliked, eigener` — nie Konto-ID oder
  E-Mail), `GET /api/galerie/<id>`, `GET /api/galerie/<id>/bild`, `POST /api/galerie/<id>/like`, `POST /api/galerie/einreichen`, `GET /api/galerie/meine`,
  `POST /api/galerie/<id>/zurueckziehen`; Admin `GET|POST /api/admin/galerie`, `POST /api/admin/galerie-neu`. Falsche Methode → 405,
  kaputtes JSON → 400, zu großer Body → 413; im Wartungsmodus gesperrt wie alle Seiten und APIs.
- **Daten:** `data/galerie.json` = Liste `{ id, code, titel, beschreibung, alias, ownerUserId, status, ablehnGrund, hervorgehoben, sort,
  bild, bildAt?, likes, bestellt, createdAt, freigegebenAt, einverstandenAt?, einverstandenFassung?, freigabeMailAt? }`,
  `data/galerie-likes.json` = `{ <id>: [Konto-ID, …] }` — beide atomar über die Schreibkette wie `users.json` —, `data/galerie-bilder/<id>.jpg`
  (eigene Bilder; mit dem Eintrag gelöscht); alles in der täglichen Sicherung mit `data/`. Einträge ohne jedes Bild (Bestand) bekommen beim
  Start einmal eine Kopie des Vorschaubilds ihres Codes.
- **Grenzen:** Eine abgewandelte Kopie eines fremden Entwurfs (z. B. 1 mm höher) ist ein anderes Design — das fängt nur die Moderation
  (Teilnahmebedingungen § 7: nur eigene Entwürfe; ein Farbwechsel wird im Admin gemeldet). Teilnahmebedingungen `/mitmachen` § 7 und
  Datenschutz `#galerie` beschreiben genau dieses Verhalten (Bild, Gravur öffentlich, Ersteller-Seite, Herzen, Teilen-Link mit Code).
- Tests: `node tools/test-galerie.mjs`, Zusammenspiel mit dem Empfehlungsprogramm `node tools/test-mitmachen.mjs`.

## Produktseiten (/vasen, /vasen/<slug>, /sets/<slug>)

Seit 05.12.2026 (SEO-Audit, G7 + SEO-10): Seiten zum Finden und Teilen, die auch ohne JavaScript funktionieren, im Look von `/faq`
(`lib/seiten.js rahmen`). Rechnung und Daten: `server.js`, Abschnitt „Produktseiten“; HTML und JSON-LD: `lib/produktseiten.js`. Texte in der
Wir-Form des Shops („wir drucken jede Vase nach deiner Bestellung einzeln“), die Kundin wird geduzt.

- **Umfang:** nur formsam-Entwürfe (freigegeben, Produkt aktiv, ohne Konto). Kundenentwürfe behalten ihre Teilen-Seite `/e/<id>` (noindex).
  Sets wie auf der Startseite (`/api/startseite`).
- **Adressen:** `slugAus(„<Titel> <Farbe>“)` – klein, ä→ae usw., höchstens 60 Zeichen (z. B. `/vasen/twist-terrakotta`); Sets
  `slugAus(<Name>)`. Hält ein anderer Eintrag, den es noch gibt, den Slug, kommt „-<id>“ dazu. Gehört er einem versteckten, gelöschten oder
  ersetzten Eintrag, übernimmt ihn der neue mit gleichem Namen (bei Vasen: gleicher Titel und gleiche Farbe) — sonst antwortete z. B.
  `/sets/trio` nach „Startbestand als Vorlage“ (neue Set-IDs) dauerhaft 410 mit noindex, obwohl „Trio“ im Shop ist; eine schon vergebene
  „trio-<id>“-Adresse leitet dann per 301 auf `/sets/trio`. `data/vasen-adressen.json` `{ vasen: { slug: Galerie-ID }, sets: { slug:
  Set-ID } }` wird beim Start, bei jedem Aufruf der Seiten, der Sitemap und von `/llms.txt` ergänzt (bzw. ein Slug neu zugeordnet), nie gekürzt. Steckt in der täglichen
  Sicherung (ganzer Ordner `data/`); beschädigt → beiseitegelegt, ohne Startabbruch. Die Farbnamen bestimmen die Adressen (Prod:
  „Matte White“ → `…-matte-white`); ein späteres Umbenennen ist sicher, alte Adressen leiten mit 301 weiter.
- **Antworten:**
  - 200 für die aktuelle Adresse.
  - 301 bei abschließendem Slash, anderer Schreibweise, `/vasen/<Galerie-ID>`, `/vasen/<nur-titel>` und bei einem alten Slug nach dem
    Umbenennen von Titel oder Farbe. `/sets` ohne Namen → `/vasen#sets`. Die Abfrage bleibt erhalten und steht vor dem Anker
    (`/sets?utm_source=x` → `/vasen?utm_source=x#sets`).
  - 410 (noindex), wenn die Adresse bekannt war, der Entwurf bzw. das Set aber versteckt oder gelöscht ist und kein neuer gleichen Namens da ist.
  - Sonst 404. Nur GET/HEAD (sonst 405).
  - Gepackt mit ETag, `Cache-Control: no-cache`, bei jeder Anfrage neu gerechnet (Aktionen). Hinter dem Wartungstor (503). Der Service
    Worker reicht die Seiten unverändert ans Netz (offline die Offline-Seite).
- **Preis:** `vaseDaten` → `priceItem`/`pricing.js`, also gleich Overlay, Warenkorb und Kasse. Dazu Steuerhinweis (`ustText`), Versandtext mit
  Link `/versand` und Lieferzeit der Position.
  - Streichpreis nur mit gültigem Bezugspreis, dann sichtbar „Niedrigster Preis der letzten 30 Tage: …“ und „Aktionspreis bis <Datum,
    Uhrzeit>“.
  - Nie den Namen oder Hinweis einer Aktion.
  - Die Preisaufstellung (Standardgröße, „Größenaufschlag für mehr Volumen“, Aufpreise) erscheint nur ohne Aktion (sonst wirkte die Summe
    wie ein zweiter Vergleichspreis).
  - Preis nur, wenn „In den Warenkorb“ geht: Ist die Farbe aus dem Shop genommen (bzw. der Entwurf gesperrt), stehen statt Preis,
    Streichpreis, „Aktionspreis bis“ und Lieferzeit nur „Derzeit nicht bestellbar.“ und der Hinweis mit „Im Konfigurator kannst du den Entwurf
    anpassen.“; die Karte auf `/vasen` zeigt „Derzeit nicht bestellbar“. Die Beschreibung (description/og) sagt „So bestellen oder im
    Konfigurator anpassen.“ nur bei bestellbaren Entwürfen, sonst „Im Konfigurator anpassen.“ (auch bei Farbe auf Anfrage).
  - Sets: Preis wie `js/ss-designs.js setPreis` (Setpreis mit Ersparnis bzw. „zusammen“). Während einer Aktion je Vase Streichpreis und
    30-Tage-Satz wie auf `/vasen/<slug>`, das Ende einmal am Preis („Aktionspreis bis …“; bei verschiedenen Enden je Vase). Mit einer Farbe
    auf Anfrage kein Betrag — auf der Set-Seite, auf der Karte in `/vasen` („Preis auf Anfrage“) und in der Set-Zeile der Startseite; mit
    einem gesperrten Entwurf ebenso kein Betrag („Derzeit nicht bestellbar.“ bzw. „Gerade nicht bestellbar“).
- **Maße:** Höhe aus dem Design; größte Breite und Öffnung aus `buildModel` (`geometry.js`) in `lib/vasen-masse-worker.js` – ein
  Hintergrund-Thread, der erst bei Bedarf startet, `unref` läuft und sich nach 60 s ohne Arbeit beendet. Aufgewärmt wird 1,5 s nach dem
  Start; eine Seite wartet höchstens 2,5 s darauf. Fehlen die Werte, steht nur die Höhe da. Gleiche Werte wie im Konfigurator (Twist 180 mm ·
  Ø 92 · Öffnung Ø 32).
- **Bilder:** zuerst der Render (`/img/startseite/design-<id>`, nur wenn die Gestaltung genau ihm entspricht), dann das Bild des Eintrags mit
  Marke „KI-Inszenierung“, Alternativtext und Hinweis. Nie `/api/design/<CODE>/thumb`. Sets: Foto (`setFotoFuer`) oder die Renders
  maßstäblich nebeneinander. Am Handy wischbar, damit der Preis im ersten Bildschirm steht; mit mehr als einem Bild ist die Leiste per
  Tastatur erreichbar (`tabindex="0"`, `role="region"`, Name „Bilder“, sichtbarer Fokusring — sonst nur in Chrome/Firefox, nicht in Safari).
  Am Desktop (ab 1024 px und 940 px Fensterhöhe) bleibt die Infospalte mit Preis und Knöpfen neben den großen Bildern stehen (sticky unter dem
  Kopf); in niedrigeren Fenstern und mit aufgeklappter Preisaufstellung nicht, sonst wäre ihr unteres Ende erst am Ende der Bilder zu sehen
  (Spalte gemessen ≈ 800 px; werden die Texte deutlich länger, die Schwelle in `PRODUKT_CSS` neu messen).
- **Pflichtangaben:** Hersteller (Firma, Inhaber, Anschrift, E-Mail wie im Impressum, Art. 19 GPSR) und die Hinweise aus
  `lib/produkthinweise.js` (Wir-Form wie auf der Rechnung; Voronoi- und Standfestigkeits-Satz nur, wenn sie zutreffen).
- **Knöpfe:**
  - „In den Warenkorb“ → `/?entwurf=<ID>&kaufen=1`: `galerie.js` öffnet den Entwurf und legt ihn wie der Dialog-Knopf einmal in den
    Warenkorb, danach ohne `?kaufen`.
  - „Im Konfigurator anpassen“ → `/?d=<CODE>#gestalten`.
  - Farbe auf Anfrage: „Farbe anfragen“ (`/#angebot`), kein Warenkorb-Knopf, kein Offer.
  - Sets: „Set im Shop ansehen“ → `/?set=<Set-ID>#sets`: `js/ss-designs.js setsRender` klappt genau dieses Set auf (einmal, danach ohne
    `?set`), dort liegt „Set in den Warenkorb“ (einen Link, der ein ganzes Set in den Warenkorb legt, gibt es nicht).
- **JSON-LD:**
  - Vase: BreadcrumbList, Product (sku = Design-Code, Höhe/Breite in mm, Bilder, Render zuerst) und der Anbieter-Knoten `#organisation`
    (OnlineStore wie auf der Startseite; Hersteller und Verkäufer verweisen per @id darauf).
  - Offer: Preis als Text mit zwei Nachkommastellen, MadeToOrder, Versand DE (0 ab Versandfrei-Grenze), `priceValidUntil` nur mit Aktion.
  - Set: ProductCollection. `/vasen`: CollectionPage mit ItemList.
  - Bewusst ohne aggregateRating, review und hasMerchantReturnPolicy (Widerrufsfrage AGB § 10 offen).
  - Die Startseite bleibt ohne Product/Offer.
- **Verlinkung:**
  - Sitemap: `/`, `/vasen`, alle `/vasen/<slug>` und `/sets/<slug>`, `/faq`, Rechtsseiten (nicht `/entwuerfe`, Canonical /).
  - `/llms.txt`: Abschnitt „Fertige Entwürfe“ mit `/vasen` und allen Vasen- und Set-Seiten (Namen, keine Preise).
  - Kopf von `/faq`, `/uhren` und den Produktseiten: „Beliebte Designs“ → `/vasen` (auf den Produktseiten `aria-current`).
  - Startseite: „Alle Designs ansehen“ und Entdecken „Alle Entwürfe“ (Kopf und Fuß) zeigen auf `/vasen`; `js/startseite.js` fängt den Klick
    weiter ab (mit JS die Ansicht „Alle Designs“ auf der Startseite).
- **Ausrollen:** erst nach Julians OK zu Umfang (nur formsam-Entwürfe) und Adressschema; längere Beschreibungen je Entwurf kommen von Julian
  (bis dahin die Galerie-Beschreibung).
- **Test:** `node tools/test-produktseiten.mjs`.

## Lampenschirme (/lampen)

Dritte Produktart `lampe` neben Vasen und Eierbechern: Auf `/lampen` gestaltet man einen Schirm (Form, Größe, Oberfläche, Farbe), knipst
das Licht an, sieht den Preis und legt ihn in den Warenkorb; wer etwas anderes möchte, schickt weiter eine Anfrage. **13 Formen,
13 Oberflächen in drei Familien, 12 Ideen** — alles ist gerechnet und im Browser geprüft, **nichts ist probegedruckt oder gemessen**
(siehe „Bewusst offen“). Planung und Quellen liegen (außerhalb des Git) in `tmp-tests/lampen/spezifikation.md` und `tmp-tests/lampen/recherche.md`.

- **Produktkern:** `public/js/lampen-produkt.js` (rein, ohne Importe) rechnet Preis, Gewicht und Druckzeit und schreibt alle Bezeichnungen —
  dieselbe Datei für `/lampen`, Warenkorb, Kasse, Server, Belege, Mails, Finanzen und Admin. Eine Position ist `{ product: 'lampe',
  config: { form, d, h, stufen?, oberflaeche, anzahl?, tiefe?, drall?, dichte?, farbe }, color, colorName, qty }`; der Server nimmt nur schon
  normalisierte Konfigurationen an (`lib/eingaben.js`, sonst 400). Keine Gravur, kein Design-Code, keine Galerie, kein Set. Den Warenkorb
  teilen sich Shop und `/lampen` über `public/js/korb-speicher.js` (localStorage); `/#warenkorb` öffnet ihn auf der Startseite. Den
  „ab“-Preis rechnet `public/js/lampen-ab.js`: kleinster Schirm plus kleinster Aufpreis einer bestellbaren Farbe.
- **Preis:** Grundpreis + geschätztes Gewicht/100 g × „Je 100 g“ + Aufschlag der Familie (Relief, Durchbrochen; Gefaltet ohne), auf 5 € minus
  10 Cent gerundet, mindestens der Mindestpreis, dazu der Farbaufpreis. Das Gewicht ist eine Näherung (`lampenGewicht`), damit Browser und
  Server ohne 3D-Netz auf den Cent gleich rechnen. Vorgabe 35 € + 15 € je 100 g, Relief +5 €, Durchbrochen +8 €, mindestens 44,90 €. Die
  12 Ideen kosten damit 49,90–74,90 €. Lampenschirme bekommen **keinen Mengenrabatt und keine Aktion** („auf alles außer
  Lampenschirmen“), Gutscheine und die Versandkosten-Grenze gelten wie sonst.
- **Admin:** Preise & Gutscheine → Karte „💡 Lampenschirme – Verkaufspreise“ (`settings.pricing.lampe = { grund, je100g, relief,
  durchbrochen, mindest }`) mit einer Tabelle, die beim Tippen die 12 Ideen neu rechnet; der Inhaber sieht dazu Material- und Druckkosten aus
  den Kostensätzen. Unzulässige Werte: 400 „Lampenschirme – <Feld>: …“, nichts wird übernommen. System → Produkte → **„Lampenschirme
  bestellbar“** (`settings.produkte.lampe`, fehlt der Wert: an). Fehlen Preise oder Schalter in einer Speicherung (anderer Bereich, alter
  Admin-Tab), bleiben die gespeicherten stehen. Ausgeschaltet zeigt `/lampen` weder Preis noch Warenkorb, nur die Anfrage; die Kasse
  lehnt Schirme ab.
- **Index:** bestellbar → `/lampen` „index, follow“, in `sitemap.xml` und mit „ab“-Preis in `/llms.txt`; ausgeschaltet noindex und in beiden nicht.
- **Kasse:** eigenes Pflicht-Häkchen `#co-lampe` (nur LED bis 7 W, PLA nicht flammhemmend und ab etwa 50 °C verformbar, ohne Fassung und
  Leuchtmittel) — nur mit einem Schirm im Warenkorb; das bisherige Vasen-Häkchen nur, wenn etwas anderes dabei ist. Wortlaut je Fassung in
  `BESCHAFFENHEIT_LAMPE_TEXTE` (`lib/produkthinweise.js`), die Fassung steht als `beschaffenheitLampe` in `order.json`. Dieselben Hinweise
  stehen auf Rechnung und Bestätigung; AGB, Widerrufsbelehrung und Versandseite nennen Lampenschirme nur, solange sie bestellbar sind.
- **Druck:** Admin → Bestellung → „STL erzeugen“ baut die Datei aus der Konfiguration (`js/schirm-arbeiter.js`, Druckqualität, sonst auf der
  Seite selbst); Druckzettel und Warteschlange nennen Form, Maße, Oberfläche, Regler und Farbe. Gramm und Minuten in Warteschlange und
  Finanzen kommen aus dem Produktkern (2 Minuten je Gramm sind eine Annahme), nicht aus den Druck-Schätzwerten für Vasen.
- **Anfragen von früher:** Bis Ende 2026 trug eine Anfrage die damalige unverbindliche Schätzung (`lampenSchaetzung`); Admin → Anfragen und die
  Mail zeigen sie bei diesen Anfragen weiter an, neue nehmen das Feld nicht mehr an.
- **Seite:** `lib/lampen-seite.js lampenSeite()` im Rahmen `rahmen()` (`lib/seiten.js`), ausgeliefert von `eigeneSeite` in `server.js` wie
  `/faq` und `/uhren` (nur GET/HEAD, gepackt, ETag, hinter dem Wartungstor). Kurzadressen `/lampenschirme`, `/lampenschirm`, `/lampe` und
  `/lampen/` → 301 `/lampen` (Abfrage bleibt). Abschnitte: Einstieg mit Titelbild, Konfigurator (`#ls-konfigurator`) mit Preis,
  Lieferzeit, Menge und „In den Warenkorb“ unter dem Druck-Check (`#ls-kauf`, nur wenn bestellbar), „Ideen zum Anknipsen“
  (`#ls-ideen`, kuratierte Schirme aus `INSPIRATIONEN`), „Ein Ring für jede Form“ (`#ls-fassung`), „Gut zu wissen“ (`#ls-wissen`) und das
  Anfrageformular (`#ls-anfrage` → `POST /api/anfrage`, Anlass `angebot`; die Antwort kommt von Hand). Ohne JavaScript bleiben die
  erklärenden Abschnitte lesbar, statt der Bedienung steht ein Hinweis mit der Kontaktadresse.
- **Dateien** (`public/lampen/`): `lampen.css` (alle Klassen mit Vorsatz `ls-`), `js/lampen-geometrie.js` (reine Geometrie ohne DOM,
  three.js und Importe — läuft im Browser, im Worker und in Node: Katalog `FORMEN`/`OBERFLAECHEN`/`INSPIRATIONEN`, `baueSchirm`,
  `pruefeDruck`, `stlBinaer`, Kurzform für die Adresse), `js/lampen-3d.js` (Bühne mit three.js r160 aus `/vendor`: hängend/stehend, Licht
  aus/an mit Durchlicht je Wandstärke und Farbe, `foto()`), `js/seite.js` (Bedienung; Zustand = `cfg`, steht als `?s=<Kurzform>` in der
  Adresse, stehend zusätzlich `&m=stehend`, mit Licht `&l=an` — nur genau diese Werte wirken, alles andere gilt als hängend bzw.
  Licht aus), `js/schirm-arbeiter.js` (Web Worker: Netz und STL abseits der Seite), `js/schirm-bilder.js`
  (gezeichnete Kachelbilder, Maßskizze, Ersatzvorschau ohne WebGL), `js/anfrage.js` (Formular), `img/` (Titelbild `hero-*`, je Idee
  `<Kennung>-[an-]600|1200.webp`, Startseiten-Teaser `teaser-<1|2|3>-400|800.webp` — alles 3D-Darstellungen aus der eigenen Bühne, keine
  Fotos, und überall so benannt).
- **Katalog** (steht nur in `lampen-geometrie.js`): 13 Formen — Kegel, Kuppel, Glocke, Kugel, Tropfen, Trommel, Stapel, Stufen, Laterne,
  Taille, Tulpe, Pilz, Zwiebel (je Form eigene Bereiche im 5-mm-Raster, zusammen Ø 130–240 mm und Höhe 80–240 mm; Stapel und Stufen mit
  2–5 Stufen). 13 Oberflächen in drei Familien: **geformt** (Kennung `gefaltet`; die Wand selbst trägt das Muster, 0,9 mm: Glatt, Rippen, Plissee,
  Lamellen, Düne, Ringe, Facetten), **Relief** (das Muster steht aus der Wand hervor, 0,9–2,2 mm: Waben, Zellen, Flechtwerk),
  **durchbrochen** (Öffnungen in einer 1,8-mm-Wand: Netz, Sterne, Schlitze). Je Oberfläche bis zu vier Regler (`anzahl`, `tiefe`,
  `drall`, `dichte` — auf der Seite heißen sie je Oberfläche anders, etwa „Falten“, „Neigung“, „Reihen“). 12 Ideen (`INSPIRATIONEN`):
  Faltenkegel, Wellenglocke, Windrad, Dünenkugel, Sanduhr, Kristall, Honigwabe, Zellenlaterne, Korbtrommel, Netzkuppel, Sternenhimmel,
  Lichtstreifen — jede Oberfläche außer Glatt genau einmal, über elf Formen (Tulpe zweimal, Stapel und Pilz ohne Idee).
- **Bedienung:** links die Bühne, rechts die Schritte **Form** (Kacheln mit Umriss und einem Satz), **Größe** (Maßskizze mit
  Leuchtmittel, Regler Durchmesser und Höhe, bei Stapel/Stufen die Stufenzahl), **Oberfläche** (Kacheln nach Familie, darunter die
  Regler der gewählten Oberfläche), **Farbe** (mit einem Satz zum Durchlicht) und **„Dein Schirm“** (Name, Maße, Lichtöffnung, Gewicht
  ca., Druck-Check, „Diesen Schirm anfragen“ — trägt Schirm und Link in die Nachricht des Formulars ein —, „Link teilen“ und, nur mit
  `shop.stlDownload`, „STL laden“). In der Bühne die Schalter „Licht“ und „Hängend/Stehend“; drehen mit Maus oder Finger und, sobald
  die Bühne den Tastaturfokus hat, mit den **Pfeiltasten** (links/rechts 8° je Druck bis ±72°, hoch/runter 6° kippen — dieselben Grenzen
  wie beim Ziehen). Kacheln sind Knöpfe mit `aria-pressed`, Regler gewöhnliche `<input type="range">` (Pfeiltasten wie üblich). Jede
  Änderung steht sofort in der Adresse (`history.replaceState`), Licht und Aufstellung ebenso — „Link teilen“ trägt beides mit; die
  gerade geladene Idee ist gerahmt, bis man etwas am Schirm verstellt; kaputte oder fremde `?s=`-Werte ergeben den Standardschirm
  (`dekodiere` nimmt nur `[a-z0-9.-]`, bekannte Kennungen und klemmt in die Bereiche). Eine Idee antippen lädt sie in den Konfigurator;
  ihr zweites Bild „Licht an“ holt die Seite erst beim Zeigen mit der Maus oder beim Tastaturfokus. Am Handy klebt die Bühne oben
  (höchstens die halbe Bildschirmhöhe), die Schritte laufen darunter durch; ohne WebGL steht eine gezeichnete Ersatzvorschau da.
- **Schnittstellen:** Ein Schirm ist `cfg = { form, d, h, stufen?, oberflaeche, anzahl?, tiefe?, drall?, dichte?, farbe }`;
  `normalisiere(cfg)` klemmt alles in die Bereiche der Form und Oberfläche, `kodiere`/`dekodiere` übersetzen in die Kurzform (z. B.
  `kuppel.220x140.plissee.a48.t4.d0.elfenbein`), `baueSchirm(cfg, { qualitaet: 'vorschau' | 'druck' })` liefert das Dreiecksnetz in
  Drucklage (mm, Fassungsring auf dem Bett) samt `info` (Maße, Gewicht ca., größter Überhang, Hinweise). Die Bühne nimmt genau dieses Netz
  (`erzeugeBuehne(behaelter)` → `zeige(netz, { hex, finish })`, `licht(an)`, `modus('haengend' | 'stehend')`, `foto()`); Server und Seite
  tauschen sich nur über `#ls-daten` aus (JSON: Farben wie `/api/colors` – ohne die, deren Kennung die Kurzform nicht trägt, der Server meldet sie einmal im
  Protokoll –, Schalter `stl` = `shop.stlDownload`, vorhandene Bilder).
  Formen, Oberflächen und Ideen liest alles zur Laufzeit aus dem Geometrie-Modul — nirgends steht eine zweite Liste.
- **Farben je Server (Lampen – Farben, seit 15.12.2026):** Die Farbfelder sind die aktiven Farben des Shops (`/api/colors`, „auf
  Anfrage“ wie alle anderen — der Schirm ist ohnehin nur anfragbar). Prod führt weniger Farben als der Test und andere Töne (Elfenbein
  `#ffffff`, Graphit `#2e2e2e`); alle 12 Ideen nutzen Farben, die es auf Prod gibt (Sternenhimmel: Graphit statt Tiefschwarz). Regel in
  `js/seite.js`: Eine **Idee erscheint nur, wenn der Shop ihre Farbe führt** — sonst zeigte ihr vorgerendertes Bild einen anderen Schirm
  als den, der beim Klick lädt; die Karte fällt weg, ihr Bild wird nicht abgerufen. Ein **Link mit einer Farbe, die der Shop nicht führt**,
  lädt in einer Ersatzfarbe (gleiche Form wie eine Idee → deren Farbe, sonst die erste Farbe des Shops) und sagt es unter dem Schirm
  („Die Farbe aus dem Link haben wir gerade nicht – …“). Die Bilder (`tools/lampen-bilder.mjs`) gehören zu den Tönen des Servers, auf dem
  sie live gehen: `--farben=<liste.json>` rendert mit einer Farbliste statt `data/settings.json` (Stand Dez. 2026 mit den Prod-Farben).
  Ändert sich ein Ton oder fällt eine Ideen-Farbe weg, die Idee umfärben bzw. neu rendern. Test: `tools/test-lampen-farben.mjs`.
- **Kennwerte und Herkunft:** alle Maße stehen an EINER Stelle, `KENNWERTE` oben in `lampen-geometrie.js` — dort ändert man sie nach dem
  ersten Probedruck; Seite (`kennwerte()` in `lib/lampen-seite.js`), Skizzen, Prüfung und Tests lesen sie von dort (fehlt ein Wert, nennt
  die Seite gar keine Maße). Einheitsfassung: glattes Loch `LOCH_D` 41 mm für E27-Fassungen mit Außengewinde (Gewinde ca. 40 mm, an
  Fassungen 39,0–40,2 mm gemessen; nie über 42 mm, der Bund einer Flanschfassung hat nur 47,5 mm), Klemmfläche `RING_AUSSEN_D` 64 mm
  (Schraubringe 55–57 mm), `RING_DICKE` 3 mm (nie über 4 mm) — abgeleitet aus Datenblättern und Maßen im Handel, **nicht** an einem
  gedruckten Teil geprüft. Drucker: `BAURAUM` Ø 240 × 240 mm (256-mm-Drucker), Linie 0,45 mm, `WAND` 0,9 mm (2 Linien), Relief 0,9–2,25 mm,
  durchbrochen 1,8 mm, nirgends unter 0,8 mm, `UEBERHANG_MAX` 45° (Grundform höchstens 40°, damit das Muster Reserve hat). Leuchtmittel:
  Hüllkörper Ø 60 × 110 mm (übliche Birnenform), die Fassung ragt vorsichtig gerechnet 45 mm in den Schirm, 20 mm Luft ringsum,
  Lichtöffnung mindestens 75 mm. Fassung am Fuß: Steht die Wand höchstens `VOLLSCHEIBE_BIS` 12 mm außerhalb des Rings, wird der Ring
  zur **Vollscheibe** bis in die Wand (5 der 12 Ideen); sonst tragen **Speichen** (3, ab einem Fußradius über 90 mm 4; je 8 mm breit, so dick wie der Ring), und innen am
  Wandfuß läuft ein **Flansch** um (`FLANSCH_BREITE` 3 mm, so hoch wie der Ring, darauf eine 1-mm-Fase unter 45°, die in die Wand
  ausläuft) — er gibt der dünnen Wand am Bett Halt. Ring, Speichen und Flansch reichen mindestens 0,4 mm in die Wand (`DURCHDRINGUNG`);
  die Körper durchdringen sich, der Slicer vereinigt sie. Speichen, Flansch und die 12-mm-Schwelle sind Konstruktionsannahmen ohne Quelle.
- **Druckbarkeit (harte Regeln — der Konfigurator kann nichts erzeugen, was sie verletzt):** (1) ohne Stützen: keine nach unten zeigende
  Fläche und keine Kante über 45° gegen die Senkrechte, außen wie innen, auch an Durchbrüchen und Speichen; (2) nichts beginnt in der Luft, die Wand ist
  ein Stück und steht auf dem Bett; (3) Wand nie unter 0,8 mm, Stege und Durchbrüche mindestens 2 mm; (4) alles im Bauraum; (5) jeder
  Körper geschlossen und einheitlich orientiert; (6) Loch, Freiraum für den Schraubring und Platz fürs Leuchtmittel bleiben frei.
  `normalisiere` und das Grundprofil halten das vorab ein (Mustertiefe wird nötigenfalls begrenzt, `info.tiefeBegrenzt`), `pruefeDruck(netz)`
  misst es danach **nur am Dreiecksnetz** nach — im Test für jede Form mit jeder Oberfläche an den Ecken der Bereiche und im
  STL-Werkzeug (im Browser zeigt der Druck-Check die Werte aus `info`). „Ohne Stützen druckbar“ ist damit eine Aussage über die
  Geometrie; probegedruckt ist noch nichts. **Kanten:** Wo eine nach außen geneigte Wand (Steigung R') auf die schräge Flanke eines
  Lochs oder Stegs trifft (Steigung s = R·|dθ/dz| der Randkurve), hängt die Ecke mit atan(√(R'² + s²)) über — weiter als jede der
  beiden Flächen für sich (40° Wand und 41° Flanke ergeben 50,4°). Durchbrochene Muster halten deshalb an jedem hängenden Lochrand
  s² + R'² ≤ tan²(44°) ein (`KANTEN_ZIEL` 44°; Flächen werden auf 43,5° gebaut, `UEBERHANG_ZIEL`): Netz-Wendeln stehen über
  ausladender Wand steiler (höhere Rauten, mitunter eine Reihe weniger; `netz.anzahl.min` steigt bei flachen Formen um bis zu 8 Stege,
  ältere Adressen werden geklemmt), Sterne bekommen dort eine längere obere Spitze oder werden schmaler, Schlitze ein höheres Dach.
  Gefaltete Grate, die über 44,8° kämen, werden repariert — erst eine längere Blende am Fuß, dann weniger Drall (Hinweis „Drall hier
  …° statt …°“), dann flacher. `pruefeDruck` misst beides am Netz (`ueberhangGrad` je Fläche, `kantenGrad` und `kanteBei` je Kante,
  Fehler ab 45,05°); `info.ueberhangGrad` — auf der Seite „Größter Überhang etwa …°“ — ist bei durchbrochenen Schirmen das Größere aus
  Flächen und Kanten, bei geschlossenen nur die Flächen (die Grate liegen dort an den 12 Ideen höchstens 0,6° darüber);
  `tools/lampen-stl.mjs` nennt beides. **Gegenprüfung an der STL-Datei** (`tools/lampen-schichten.mjs`, schneidet wie ein Slicer in
  0,2-mm-Schichten und kennt das Geometrie-Modul nicht), Schlussabnahme 15.12.2026: alle 12 Ideen bestanden (Auflage am Rand
  34,7–44,0°), ebenso 5 durchbrochene Schirme mit allen Reglern am Anschlag (höchstens 43,9°) und die 13 Schirme, an denen die Kanten
  vorher auffielen (vorher 46,1–50,4°, jetzt höchstens 44,0°); dazu die Gegenprüfung der Kantenregel mit 270 eigenen STL (höchstens
  44,51°, eine gefaltete Fläche) — nirgends mehr „Kante steiler als 45°“. Einzige Auffälligkeit: Stapel mit Rippen und starkem Drall
  (`stapel.130x240.s5.rippen.a72.t6.d90` und `d145`, `….s3….d145`) meldet an einem Knick der Stapelform eine Wand von nahezu 0 mm an
  einer einzelnen Messstelle — das Schichtbild zeigt dort eine normale Wand, `pruefeDruck` sieht nichts; ungeklärt (siehe unten).
- **Texte (Regeln aus der Recherche, `tools/test-lampen.mjs` prüft sie samt Liste verbotener Wörter):** nur „E27-Fassungen mit
  Außengewinde und Schraubring“, Maße als abgeleitet („einzelne Fassungen können abweichen“), nur LED bis 7 Watt
  (`LAMPEN_LED_WATT`, vorsichtige Grenze für PLA, kein Messwert), nur der Schirm, PLA „nicht flammhemmend“. Nie: „hitzebeständig“,
  „geprüft“, „sicher“, „genormt“, „passt auf jede Fassung“, CE oder Normen als Versprechen, Markennamen, Rechtliches. Wir-Form, du, Halbgeviertstrich.
- **Einbau im Shop (beworben seit 15.12.2026, Julian: „bewirb das jetzt auf der Hauptseite“):** Startseite — Kopf „Lampen · Neu“
  (hinter „Sets“, vor „Entdecken“; am Handy steht er mit der ganzen Navigation im Menü-Blatt), im Hero über der Dachzeile der Link
  „Neu · Lampenschirme aus dem 3D-Drucker →“ (Titel und Foto bleiben Vase), Abschnitt `#ss-lampen` gleich nach den Kategorie-Kacheln,
  vor „Beliebte Designs“ („Neu bei formsam“ / „Lampenschirme“, ein Absatz, „ab“-Preis solange bestellbar, Knopf „Schirm
  gestalten“, drei Teaserbilder 4:5; CSS `.ss-lampen-*` in `css/startseite-szenen.css`; jedes Bild führt zu genau seinem Schirm samt
  Licht, `/lampen?s=…[&l=an]` — Kurzform, Aufstellung und Licht müssen zu `TEASER` in `tools/lampen-bilder.mjs` passen, die Kurzformen
  gültig bleiben, der Test prüft die Gültigkeit) und im Fuß „Lampenschirme · Neu“. Das Schild „Neu“ (`.ss-neu`, gefüllt in `#a4532f`, Weiß
  darauf 5,4:1) und der Hero-Hinweis stehen im eigenen Block „Lampen“ am Ende von `css/startseite.css`; stehen fünf Links im Kopf, wird
  die Navigation per `:has()` enger (mit vier bleibt sie wie bisher). Kopf und Fuß von `rahmen()` (`lib/seiten.js`, `NEU_CSS`): „Lampen ·
  Neu“ vor „FAQ“ (am Handy rechts in der Logo-Zeile, damit der Kopf nicht höher wird) und „Lampenschirme · Neu“ hinter „Häufige Fragen“;
  `/lampen` nutzt die Option `kopf` von `rahmen()` (lampen.css, Import-Map und noscript-Stil im `<head>`). Suche (`js/ss-suche.js`):
  „Lampenschirme · Neu“, Treffer bei „Lampe“, „Lampenschirm“, „Schirm“, „Leuchte“. Service Worker unverändert
  (`formsam-v7`): `/lampen` geht wie jeder Seitenaufruf außerhalb der Startseite unverändert ans Netz (offline die Offline-Seite), Dateien
  unter `/lampen/` speichert er nicht, und unter `/vendor`, `/fonts`, `/env`, `/img/gallery` wurde nichts getauscht.
- **Werkzeuge:** `node tools/lampen-stl.mjs <Kurzform | Ideen-Kennung | alle> [Zielordner]` schreibt STL in Druckqualität (Vorgabe
  `tmp-tests/lampen/stl/`) und nennt je Datei Maße, Dreiecke, Gewicht, Überhang und das Ergebnis von `pruefeDruck` (Exit 0/1/2).
  `node tools/lampen-schichten.mjs <datei.stl> … [--schicht=0.2] [--zelle=0.15] [--bild=<ordner>] [--protokoll=<datei.jsonl>]` ist die
  unabhängige Schichtprüfung an der fertigen STL-Datei (importiert nichts aus `public/lampen/js/`): Netz dicht und ein Teil, Auflage
  Schicht auf Schicht (Überhang, Inseln, Brücken, Kanten), Wandstärke, Stege und Lochweiten, Fassung (Loch, Klemmfläche, Freiraum,
  Lichtöffnung); eine Zeile je Datei, darunter jede Auffälligkeit, auf Wunsch Bilder der Schichten; Exit 0/1/2, 3–8 s je Idee.
  `bash tmp-tests/review/chrome-run.sh lampen-bilder tools/lampen-bilder.mjs [alle | ideen | titel | teaser | <Kennung> …] [--neue]
  [--aufraeumen]` rendert alle Bilder aus der echten Bühne (eigene Instanz, Chrome mit SwiftShader, höchstens 12 Minuten je Lauf — mit
  `--neue` macht es dort weiter); Auswahl von Titelbild und Teasern oben im Werkzeug (`TITELBILD`, `TEASER`), eigene Ansicht einzelner Ideen in `IDEEN_EIGEN` (eine Zeile je Idee). `--aufraeumen` löscht nichts: Ideen-Bilder ohne Idee
  wandern nach `tmp-tests/lampen/bilder/papierkorb/<Zeitpunkt>/` (sie sind nicht im Git); bei leerer Ideenliste wird nicht aufgeräumt.
  Je Bild vermerkt das Werkzeug in `tmp-tests/lampen/bilder/stand.json` (`__quellen`), aus welchem Stand von `lampen-geometrie.js` und
  `lampen-3d.js` es stammt; `tools/test-lampen.mjs` wird rot, sobald sich eine der beiden Dateien ändert — dann `… alle --neue`.
- **Tests:** `node tools/test-lampen-geometrie.mjs` (Katalog, Profile, Netze aller Kombinationen mit eigener Messung am Netz, absichtlich
  beschädigte Netze, STL, Kantenmaß mit Gegenproben; ≈ 6 Minuten — mit `--alles` zusätzlich die große Matrix: jede Form × jede Oberfläche × fünf Größen × jede
  Reglerecke, jede Kombination und alle Ideen in Druckqualität, 760 Zufalls-Schirme, ≈ 35 Minuten; `--protokoll=<datei>` schreibt
  dabei je Netz eine Zeile) und `node tools/test-lampen.mjs` (Gerüst und Texte der Seite samt Kennwerten, Formular,
  Adressen, Bilder je Idee — schlägt fehl, wenn zu einer Idee Bilder fehlen —, Einbau in Startseite, Fuß und Suche, Sitemap/llms.txt,
  Wartung; eigene Instanz + Fake-SMTP). Verkauf: `test-lampen-produkt.mjs` (Preis, Gewicht, Grenzen, Spiegel der Kataloge), `test-kasse.mjs`
  Abschnitt 11 (Bestellung allein und gemischt, Häkchen, Belege, CSV, Sperren), `test-admin.mjs` Abschnitt 7, dazu `test-mail`,
  `test-recht`, `test-finanzen`, `test-anfrage` und `test-pdf-einbau`. Den Teaser prüft zusätzlich `tools/test-startseite.mjs`. Nach Änderungen an Durchbrüchen
  außerdem `tools/lampen-stl.mjs alle` und darüber `tools/lampen-schichten.mjs` laufen lassen (kein Teil der Tests: schreibt STL von
  einigen MB je Idee, ≈ 1 Minute). Stand der Schlussabnahme (15.12.2026, nach der Kantenregel): `test-lampen-geometrie` 102 bestanden
  (`--alles` 107 laut Kantenregel-Paket), `test-lampen` 250, Schichtprüfung 12 von 12 Ideen. Abnahmen am 15.12.2026 (Skripte,
  Protokolle, Bildschirmfotos bei 1440 und 390 px und alle sichtbaren Texte in `tmp-tests/lampen/abnahme/` und — nach der
  Kantenregel, gleiche Bildnamen zum Vergleichen — `tmp-tests/lampen/abnahme2/`, außerhalb des Git): alle 12 Ideen, je Oberfläche ein
  Link, die drei Teaser-Links samt Licht, kaputte `?s=`-, `&m=`- und `&l=`-Werte, „Link teilen“, Rahmen der Ideen, „Gut zu wissen“ bei
  1440/1024/768/390 px, STL aus dem Browser (gleiche Dreieckszahl wie `lampen-stl.mjs`), Anfrage samt Mail, Wartungstor.
- **Bewusst offen (für Julian):** Verkauft wird, ohne dass das Folgende gemacht ist: das Lochmaß an einem gedruckten Ring und echten
  Fassungen prüfen (Passstück); je Form und Oberfläche ein Probedruck; ein Dauertest mit Temperaturmessung am Fassungsring — die Grenze
  von 7 Watt ist vorsichtig gewählt, aber nicht gemessen; Gewicht und Druckzeit an echten Drucken nachprüfen und die Preise danach
  anpassen; die Farben im Durchlicht sind geschätzt, nicht gemessen. Verkauft wird nur der Schirm (mit Fassung und Kabel wäre es eine
  betriebsfertige Leuchte mit ganz anderen Pflichten — vorher klären). Dazu aus den Abnahmen: ob Ecken und Grate bei 44° im echten Druck sauber werden,
  zeigt erst ein Probedruck (gerechnet und an der STL nachgemessen, nicht gedruckt); die Stelle mit Wand ≈ 0 mm, die die
  Schichtprüfung bei Stapel/Rippen mit starkem Drall meldet (Kern prüfen: Innenhaut an Knicken der Form); auf flachen, stark
  ausladenden Formen ändert der Netz-Regler „Dichte“ wenig oder nichts (die Kantenregel deckelt die Wendelsteigung, z. B.
  `kegel.240x100.netz.a24.q1` … `q5` gleich — Regler dort kappen oder umverteilen); beim Sternenhimmel sind die Sterne auf den
  schrägen Stufen schmaler als vorher; die Lichtwirkung in Sätzen und Bildern (Streifen, Lichtpunkte, Schattenspiel an der Wand) ist
  eine 3D-Darstellung, nicht gemessen; die Bühne lief in allen Prüfungen nur in Chrome mit Software-Grafik — auf echten Handys und
  echter Grafik-Hardware fehlt die Probe.

## Rechnungen und Rechtstexte als PDF

Belege und Rechtstexte setzt der Shop selbst als PDF (`lib/html-pdf.js` + `lib/pdf.js`, ohne Fremdpakete, ohne Browser): aus
genau der HTML-Datei bzw. Druckfassung, die es ohnehin gibt — A4, Schriften Inter und Fraunces eingebettet (Teilmengen), Text
kopierbar, bei mehr als einer Seite unten „Seite n von m“. Grundsatz: **lieber keine PDF als eine falsche.** Der Satz arbeitet
streng (Zeichen ohne Glyphe, nicht unterstützter Aufbau, Selbstprüfung von Zeichen-Bilanz und Rändern → Fehler statt Datei);
dann bleibt es beim Link auf den HTML-Beleg bzw. beim Rechtstext als HTML-Anhang. Eine PDF-Panne hält nie eine Bestellung, die
Antwort an die Kasse oder eine Mail auf. Im Protokoll steht nur Code, Codepunkt und Bestellnummer
(„📄 PDF rechnung FS-… nicht erzeugt: GLYPH_MISSING U+738B – stattdessen Link bzw. HTML“), keine Kundendaten.

- **Belege** (`ensureBelegPdf`): `orders/<ID>/rechnung.pdf`, `gutschrift.pdf`, `storno.pdf` entstehen einmal aus der gespeicherten
  `.html` (Erstellungsdatum = Belegdatum, gleiche Datei → gleiche Bytes), werden atomar und nur angelegt, nie ersetzt (0600), und
  gleichzeitige Abrufe teilen sich eine Erzeugung. Abruf: `/orders/<ID>/<beleg>.pdf?k=<accessKey>` (Schlüssel wie beim HTML-Beleg,
  Admin-Kopf, Altbestand ohne Schlüssel), `inline` mit Dateinamen `formsam-Rechnung-<Nummer>.pdf` (`formsam-Gutschrift-…`,
  `formsam-Stornorechnung-…`), `no-store`, `noindex`; mit `&dl=1` als Download (`attachment`). Die Datei entsteht beim ersten
  Abruf; scheitert der Satz → 302 auf die HTML-Fassung mit `&pdf=0`.
  Links: Leiste neuer Belegseiten („PDF herunterladen“ mit `dl=1`, der Schlüssel kommt aus der Adresse der Seite, nie aus der Datei;
  bei `pdf=0` steht dort statt des Links „Für diesen Beleg gibt es keine PDF-Datei – über „Drucken“ kannst du ihn als PDF
  speichern.“), Konto (`invoicePdfUrl`, `stornoPdfUrl`, `gutschriftPdfUrl`), Admin-Drawer, Erfolgsmeldung der Kasse
  (`invoicePdfUrl` aus `/complete`).
- **Mails:** Bestellbestätigung mit Rechnung, AGB und Widerrufsbelehrung (mit Muster-Widerrufsformular) als PDF; Admin-Kopie mit der
  Rechnung; Storno-Mail mit der Stornorechnung; erledigte Reklamation mit Gutschrift mit der Gutschrift. Der Mailtext nennt nur, was
  wirklich anhängt. „Erneut“ im Versandprotokoll und „senden“ im Drawer hängen dieselben Dateien wieder an. Die PDFs entstehen im
  Hook nach der Antwort an die Kasse, nicht vorher.
- **Rechtstexte als Nachweis:** Die beim Abschluss verschickten AGB- und Widerrufs-PDFs liegen je Bestellung in `orders/<ID>/agb.pdf`
  und `widerruf.pdf` (nicht über die Route abrufbar); „Erneut“ schickt diesen damaligen Stand, auch wenn sich Texte oder Firmendaten
  seither geändert haben. Fehlen sie (Bestellung von vor dem Update, oder damals ging nur HTML), gilt die heutige Fassung.
  Gleiche Druckfassung → dieselben Bytes (Zwischenspeicher je Hash, Datum = Stand der Rechtstexte).
- **Unvollständige Firmendaten** (Inhaber fehlt, Anschrift unvollständig oder Platzhalter Musterstraße/00000/Musterstadt, keine
  gültige E-Mail): keine Rechtstext-PDF (`INCOMPLETE`), die Bestätigung bekommt AGB und Widerrufsbelehrung wie früher als HTML.
- **Kundendaten** aus der Kasse ohne C0/C1-Steuerzeichen und unsichtbare Formatzeichen (Bidi-Marken, Null-Breiten-Zeichen …) — so
  stehen auf Beleg und PDF nur sichtbare Zeichen. Der Gravurtext verliert dieselben Zeichen, die auch die Druckdatei mangels Glyphe
  weglässt, und wird nie gekürzt (die Prüfung lässt bis 40 Zeichen zu wie Design-Codes und Listen, das Kassenfeld hat 30): Beleg,
  PDF und gedruckte Vase tragen denselben Text. Ein weiches Trennzeichen (U+00AD) graviert die Druckdatei als Strich — Bestellung,
  Beleg und Preis führen es deshalb als „-“ („Anna“ + U+00AD + „Tom“ → „Anna-Tom“). Eine Gravur nur aus unsichtbaren Zeichen ist
  keine Gravur — kein Aufpreis (`priceItem` und `pricing.js` gleich).
- **Vorlage neuer Belege** (gespeicherte Belege bleiben, wie sie sind): Mengen und Beträge der Positionstabelle rechtsbündig,
  Tabellenkopf in `<thead>` (wiederholt sich auf Folgeseiten), Rücksendezeile darf umbrechen, geschützte Leerzeichen zwischen Zahl
  und Einheit („150 mm“, „19 %“, „14 Tagen“) sowie in Telefonnummer und IBAN. Auf dem Handy (bis 640 px, nur Bildschirm:
  `@media screen`, den Block übergeht der PDF-Satz) stehen die Positionen als Karten — Bezeichnung, darunter „Menge × Einzelpreis ·
  Rabatt · Summe“ (ohne Rabatt ohne Angabe) — nichts ragt über den Rand; Druck und PDF bleiben die Tabelle.

**Grenzen:** keine Unterschneidung und keine Ligaturen (Text gut 0,5 % breiter als im Browser, vereinzelt bricht ein Wort früher
um); Zeichen, die Inter/Fraunces nicht haben (Emoji, Chinesisch, Arabisch …), ergeben keine PDF, sondern den Link; alte Belege
(auch aus der Zeit vor dem formsam-Design) werden unverändert wiedergegeben, wie sie gespeichert sind; keine Bilder, kein
PDF/A. Schriften: `lib/pdf-fonts/` (feste Schnitte aus den Originalen von google/fonts, SIL Open Font License 1.1 —
`OFL-Inter.txt`, `OFL-Fraunces.txt`, Herkunft und Fassung in `LIESMICH.md`); sie werden nur vom Server gelesen.
Tests: `node tools/test-pdf.mjs` (PDF-Kern), `node tools/test-html-pdf.mjs` (Satz), `node tools/test-legal-pdf.mjs` (Druckfassung),
`node tools/test-pdf-einbau.mjs` (Shop: Mails, Route, Rückfälle).

## Financial Deep Dive (Admin → 📈, nur Inhaber)

P&L auf Produktebene: Admin → **📈 Financial Deep Dive** (direkt nach „Bestellungen“; nur Rolle **Inhaber** — Bereich, Routen und der
Schalter im Drawer, der Server prüft selbst). Gerechnet wird nur in `lib/finanzen.js` (rein, ohne Ein-/Ausgabe); Tabelle, P&L, Kennzahlen
und CSV kommen aus derselben Auswertung, in ganzen Cent — **Σ Positionen = P&L = Σ Tage/Wochen/Monate/Jahre auf den Cent** (Beträge einer
ganzen Bestellung verteilt `verteile()` nach dem größten Rest, Gleichstand: frühere Position).

- **Kennzahlen** Heute, Diese Woche (ab Montag), Dieser Monat, YTD (mit Vorjahr bis zum gleichen Tag): Umsatz nach Erstattungen, Gewinn, Marge.
- **Filter** Heute · Diese Woche · Dieser Monat · YTD · Vorjahr · Gesamt · Eigener Zeitraum — gilt für P&L, Positionen, „Offen“, CSV.
  „Gesamt“ (bzw. nur „bis“) beginnt am ersten Bestelltag, laufen Fixkosten schon früher, ab deren Beginn — der erste Monat trägt so dieselben
  Fixkosten wie mit „Vorjahr“/„YTD“ (Gesamt = Vorjahr + YTD). Ein vom Filter angeschnittener Zeitraum (z. B. „Diese Woche“ als Monat, KW 53
  im YTD ab 01.01.) trägt „nur …“ unter dem Spaltenkopf und im Tooltip des Diagramms (`perioden[art][].teil = { von, bis }`); der laufende
  Zeitraum bis heute nicht.
- **Konsolidierte P&L** (Tag · Woche · Monat · Jahr · YTD): Spalte „Zeitraum“ + Zeiträume (neueste zuerst; Tabelle bis 31 Tage/26 Wochen/24 Monate)
  mit Bestellungen, Stück, Listenumsatz, Rabatten (Aktion, Mengenrabatt, Set-Rabatt, Gutscheine, Empfehlungscodes), Warenumsatz, Versanderlösen,
  Gesamtumsatz, Erstattungen, Material, Druck, Arbeit & Gravur, Verpackung, Versandkosten, Zahlungsgebühren, Provisionen, **Gewinn
  (Deckungsbeitrag, vor Steuern)**, Marge (Gewinn ÷ Umsatz nach Erstattungen); mit Fixkosten > 0 auf Monat/Jahr/YTD/Zeitraum „Ergebnis nach
  Fixkosten“ (angebrochene Monate nach Tagen bis heute, ab „Fixkosten ab“ bzw. dem Monat der ersten bezahlten Bestellung). Säulendiagramm
  Umsatz/Gewinn (Inline-SVG, Tooltip). Darunter sichtbar „So liest du die P&L“ (Listenumsatz − Rabatte = Warenumsatz, + Versanderlöse =
  Gesamtumsatz, − Erstattungen = Umsatz nach Erstattungen, − Kosten = Gewinn) und zum Aufklappen „Alle Posten erklärt“ (dieselben Texte wie die
  Tooltips — am Handy/Tablet gibt es keinen Hover); unter der Positions-Tabelle ebenso „Alle Spalten erklärt“.
- **P&L je Position**: Bestelldatum, Bestellung, Design-Code, Produkt/Form, Menge, Listenpreis (Normalpreis × Menge), Rabatte (kompakt mit
  Aufschlüsselung, „Alle Spalten“ einzeln), Verkaufspreis, Produktionskosten (Material = g × €/kg, Druck = min × €/h, Arbeit, Gravur), sonstige
  Kosten (anteilig Verpackung, Versandkosten − Versanderlös, Zahlungsgebühr; Provision der Position — Detail „Versand 5,49“ / „− Erlös
  4,90“), Erstattung, Profit, **Marge = Profit ÷ Umsatz nach Erstattung** (Verkaufspreis + Versanderlös − Erstattung; dieselbe Definition wie
  in der P&L — die Fußzeile ergibt genau die Marge der P&L; „Umsatz nach Erstattung“ als Spalte unter „Alle Spalten“ und in der CSV).
  Sortierbar, Suche nach Design-Code/Bestellnummer, Fußzeile = Summe der gefilterten Positionen, erste Spalte (Datum, Bestellnummer) bleibt
  beim Wischen stehen, **⬇ CSV** (Semikolon, Dezimalkomma, UTF-8 mit BOM, Formel-Schutz für Text).
- **Was zählt:** Rechnung + bezahlt (Überweisung und eine PayPal-Zahlung, die PayPal noch prüft, erst mit „Zahlung eingegangen“) + nicht storniert, am **Bestelldatum** (`createdAt`, deutsche
  Zeit, Sommerzeit; Wochen = ISO-Kalenderwochen Mo–So). Offene Rechnungen stehen unter **„Offen (noch nicht bezahlt)“** mit möglichem
  Umsatz/Gewinn. Erstattungen (erledigte Gutschrift/Erstattung, kein Nachdruck) mindern den Umsatz der Bestellung (zu deren Datum). Ein
  Guthaben ist Zahlung, kein Rabatt. **„Nicht in der Auswertung“** (z. B. Testbestellung): Schalter im Bestell-Drawer unter „📈
  Finanzauswertung“ (`order.finanzenAus`, Eintrag im Verlauf), Liste mit „Wieder aufnehmen“ im Bereich — sie zählen auch in der Übersicht
  (Umsatz gesamt/30 Tage, Kopfzeile, Kunden-Umsatz) nicht; die Übersicht rechnet brutto (Kachel „brutto · netto & Gewinn: 📈“ für den
  Inhaber). Regelbesteuerte Rechnungen (`order.steuer.kleinunternehmer === false`) netto wie auf der Rechnung; Kleinunternehmer: Brutto =
  Netto. Ältere Rechnungen ohne `order.steuer`: Status aus `rechnung.html` einmal je Serverlauf gelesen und gemerkt (Warnung „nicht
  feststellbar“ höchstens einmal je Rechnung).
- **Kostensätze** (`settings.finanzen`, im Bereich speichern, streng geprüft, 400 mit Meldung; Standard = Schätzwerte, deutlich markiert, bis
  zum ersten Speichern): Filament €/kg (25), Druck €/h Strom + Verschleiß (0,30), Arbeit €/Stück (0), Gravur-Aufwand €/Stück mit Gravur (0),
  Verpackung €/Bestellung (1,50), Versandkosten €/Bestellung (5,49; ein Satz für Deutschland), PayPal % + fix (2,99 % + 0,39 € wie die
  Händler-Preisliste von PayPal Deutschland — **mit dem eigenen PayPal-Konto abgleichen**: Aktivitäten → Zahlung → „Gebühr“), Überweisung
  €/Zahlung (0), Fixkosten €/Monat (0) und „Fixkosten ab“. Noch nie gespeicherte Sätze (ohne `gespeichertAt`) bekommen beim Start den
  aktuellen Standard. Ungültige Eingaben: 400 mit `feld` (der Admin markiert das Feld), „1.200“ → „bitte ohne Tausenderpunkt“. Die
  Kostensätze stehen nicht in `/api/admin/data` (das lädt auch ein Mitarbeiter), nur in `/api/admin/finanzen` und im Export (beides nur
  Inhaber). Gramm und Minuten je Position aus
  System → Druck-Schätzwerte über **`public/js/druck-schaetzung.js`** — dieselbe Schätzung wie Druckwarteschlange, Drawer und Filamentbedarf
  (admin.html lädt sie als Modul nach `window.druckSchaetzung`). Kleinunternehmer tragen Kosten brutto ein, sonst netto.
- **Nicht erfasst:** Nachdrucke aus Reklamationen, Fehldrucke, Rücksendekosten, Steuern; Kosten sind Schätzungen.
- **Routen** (alle in `NUR_INHABER`): `GET /api/admin/finanzen?zeitraum=heute|woche|monat|ytd|vorjahr|gesamt` bzw. `?von=JJJJ-MM-TT&bis=…`
  (Zeitraum in deutscher Zeit vom Server) · `GET /api/admin/finanzen.csv` (gleiche Parameter + `q`) · `POST /api/admin/finanzen/einstellungen`
  `{ stand, einstellungen }` (stand = `gespeichertAt` der geladenen Sätze; inzwischen anderswo gespeichert → 409) · `POST
  /api/admin/finanzen/auswertung` `{ orderId, aus }`. Prüfung: `node tools/test-finanzen.mjs`.

## Admin-Benutzer und Passkeys

Den Admin können mehrere Personen nutzen, jede mit eigenem Zugang (`data/admins.json`, atomar geschrieben wie `users.json`; eine
beschädigte Datei bricht den Start ab). Je Benutzer: Name, E-Mail, Rolle, optional ein Passwort (scrypt-Hash wie bisher) und beliebig
viele **Passkeys** (Anmeldung mit Fingerabdruck, Gesicht oder Geräte-PIN; gespeichert wird nur der öffentliche Schlüssel).

- **Umstellung (automatisch):** Fehlt `admins.json`, legt der Start ein Inhaber-Konto „Inhaber“ an — E-Mail aus den Firmendaten, Passwort
  = das bisherige Admin-Passwort. Es gilt also weiter: auf der Anmeldeseite mit dieser E-Mail **oder ohne E-Mail** nur mit dem Passwort.
  Werkzeuge, Prüfskripte und alte Admin-Tabs, die das Passwort im Kopf `x-admin-key` schicken, laufen unverändert weiter (als Inhaber).
- **Rollen:** **Inhaber** darf alles. **Admin** darf alles außer Benutzerverwaltung, Zugangsdaten (SMTP-Zugang samt öffentlicher
  Shop-Adresse, PayPal-Client-ID/-Secret/-Sandbox, Wartungs-Kennwort), **Bankverbindung** des Shops (IBAN, BIC, Bank, Inhaber:in — Ziel
  jeder Vorkasse-Überweisung), **Absender- und Meldeadressen** der Shop-Mails (Admin-Adresse für Kopien und Meldungen, Reply-To,
  Absender-Adresse und -Name, E-Mail-Adresse des Shops — Impressum, Widerruf per Mail, Ersatz für eine leere Admin-Adresse) und Sicherung/Export kompletter Kundendaten (JSON-Backup, Bestell-CSV). Schalter wie „E-Mail-Versand
  aktiv“, „Kopie neuer Bestellungen an mich“, „PayPal anbieten“ oder „Wartungsmodus an/aus“ darf auch ein Admin (die gesperrten Felder
  sind für ihn ausgegraut). Der Server prüft das selbst (403) — Routen in `NUR_INHABER`, Felder der Einstellungen in
  `adminZugangImPatch`/`adminZugangsdatenGeaendert` (server.js). Neue Admin-Routen mit Geld- oder Finanzdaten gehören ausdrücklich in
  `NUR_INHABER`. Ändert sich die Bankverbindung oder eine Absender-/Meldeadresse, geht ein Hinweis (alt → neu, IBAN maskiert, wer, wann)
  an alle aktiven Inhaber und an die **bisherige** Admin-Adresse, dazu eine Zeile im Protokoll (`zielAenderungMelden`). Verglichen wird,
  wie ein Wert wirkt, nicht wie er dasteht: IBAN/BIC ohne Leerzeichen und Groß/Klein, Bank und Inhaber:in mit zusammengefasstem Leerraum,
  Adressen ohne Groß/Klein, leer = fehlend, ein leerer Absender-Name = „formsam“ (so versendet der Mailer; das Feld zeigt dann leer mit
  Platzhalter), die öffentliche Shop-Adresse nur als Ursprung — was die Oberfläche unverändert zurückschickt, ist nie eine Änderung (keine 403
  für Mitarbeiter, keine falsche Hinweis-Mail). Dafür muss die Oberfläche jedes geschützte Feld auch füllen: Speichern schickt `mail` und
  `company` immer ganz mit, ein Feld, das `fillMail`/`fillCompany` nicht setzt, ginge leer zurück (Mitarbeiter: 403, Inhaber: z. B.
  Reply-To still gelöscht) — `tools/test-admins.mjs` lädt die Formulare aus admin.js und speichert sie unverändert.
  Mindestens ein aktiver Inhaber bleibt immer; die eigene Rolle und den eigenen Zugang ändert niemand selbst.
  **Empfehlungsprogramm und Galerie:** Programm-Einstellungen (auch „Empfehlungslink für alle“) und Sätze, **Freischalten, Ändern,
  Beenden und „Mail senden“** einer Partner-Freischaltung, eigene Sätze und Sperren von Teilnehmern, Auszahlungen (als ausgezahlt markieren,
  Guthaben-Code erzeugen, selbst anlegen) und der Auszahlungs-CSV nur **Inhaber** (`/api/admin/empfehlung/einstellungen|anlegen|auszahlung|
  auszahlungen.csv|freischalten|freischaltung-ende|partner-mail` in `NUR_INHABER`; Satz, Sperre, Code, Rabatt, Aktion und Mail in der Route
  `…/teilnehmer`); ein Admin sieht den Bereich und die Kundenliste ohne diese Knöpfe (nur Badges), IBAN/PayPal-Adressen nur maskiert (auch in der Datenauskunft `user-export`), und darf Anzeigenamen ändern. Galerie-Moderation (`/api/admin/galerie`, `…/galerie-neu`)
  dürfen **beide** Rollen. Protokollzeilen dieser Aktionen nennen den Admin-Benutzer, Auszahlungen speichern ihn (`erledigtVon`/`angelegtVon`).
  **📈 Financial Deep Dive** (Umsatz, Gewinn, Kostensätze, CSV, „nicht in der Auswertung“) nur **Inhaber** (`/api/admin/finanzen…` in `NUR_INHABER`).
- **Anmeldung:** „Mit Passkey anmelden“ (auffindbare Passkeys, Nutzerprüfung Pflicht) oder E-Mail + Passwort. Danach gibt der Server eine
  **Admin-Sitzung** aus: zufälliges Token, gespeichert nur als SHA-256 (`data/admin-sitzungen.json`), 12 Stunden gültig, nach 2 Stunden
  ohne Klick vorbei. Die Oberfläche schickt es im Kopf `x-admin-key` als `s.<Token>` (kein Cookie); steht im Tab noch ein Passwort,
  tauscht sie es nach dem Laden gegen eine Sitzung. Die Anmelde-, Passkey- und Einladungs-POSTs (und alle übrigen unter Mein Zugang/
  Benutzer) nimmt der Server nur als `Content-Type: application/json` an und nicht, wenn der Browser `Sec-Fetch-Site` mit einer fremden
  Seite meldet — eine fremde Webseite kann so keine Fehlversuche auslösen und die Admin-Anmeldung ihres Besuchers sperren.
  „Abmelden“ beendet die Sitzung, ein Passwortwechsel die anderen Sitzungen des Benutzers, Deaktivieren und Löschen alle. **Neue Zugänge**
  (Passkey hinzufügen, Benutzer einladen, neue Einladung) und **Zugangsdaten des Inhabers** (SMTP-Zugang, öffentliche Shop-Adresse, PayPal-
  Zugang, Wartungs-Kennwort, Bankverbindung, Absender-/Meldeadressen in den Einstellungen — 403 `code: 'bestaetigen'`, die Oberfläche fragt
  und speichert dann denselben Stand) gehen
  nur in den ersten 10 Minuten nach der Anmeldung ohne Nachfrage, danach fragt der Admin kurz nach Passwort oder Passkey — ein gestohlenes,
  älteres Sitzungs-Token wird so nicht zum dauerhaften Zugang und kann weder Einladungs- und Reset-Links noch Überweisungen oder Admin-Kopien auf eine fremde Adresse umbiegen. Im Wartungsmodus
  bleibt der Admin hinter dem Tor; eine Anmeldung erneuert die Freigabe (30 Tage) des Browsers.
- **Passkeys gehen nur über `https://` unter der öffentlichen Shop-Adresse** (Admin → E-Mail → Öffentliche Shop-Adresse, auf dem
  Produktivserver `https://www.formsam.com` → Passkey-Domain `www.formsam.com`). Über http mit IP-Adresse (Testserver) zeigt die Anmeldung
  nur E-Mail + Passwort und einen Hinweis. Direkt über `http://localhost:<port>` ohne Proxy (Entwicklung, Prüfung) gilt die Domain `localhost`.
  Umgesetzt ohne Fremdpakete in `lib/webauthn.js`: CBOR lesen, COSE-Schlüssel ES256/EdDSA/RS256, Attestation „none“ (Format egal,
  Statement nicht geprüft), Prüfung von Typ, einmaliger Challenge (5 Minuten), Herkunft, rpId-Hash, Flags (UP+UV), Signatur,
  Benutzerkennung (zufällig, keine E-Mail) und Zähler (läuft er rückwärts, wird abgelehnt und protokolliert — kopierter Schlüssel?;
  meldet ein Passkey, der bisher gezählt hat, plötzlich 0, wird angemeldet, aber im Protokoll gewarnt). Die Felder der Browser-Antwort
  (clientDataJSON) werden typstreng geprüft: challenge und origin als Text, crossOrigin fehlt oder ist `false`.
- **Benutzer einladen** (Admin → Benutzer, nur Inhaber): Name, E-Mail, Rolle → Einladungsmail mit einmaligem Link
  (`/admin?einladung=…`, Token nur als SHA-256 gespeichert, 48 Stunden gültig). Dort legt die Person gleich einen Passkey an und/oder ein
  Passwort fest (8–200 Zeichen) und ist danach angemeldet. Ist der Versand aus, zeigt der Admin den Link zum Weitergeben. Im Wartungsmodus
  braucht die eingeladene Person zusätzlich das Zugangskennwort. Weiter: Rolle ändern, deaktivieren/aktivieren, löschen, Passkeys
  widerrufen (beim Passkey eines **anderen** Benutzers enden alle seine Sitzungen, beim **eigenen** nur die mit diesem Passkey geöffneten —
  für alle anderen unter Mein Zugang „Alle meine Sitzungen beenden“), „Neue Einladung“ (frischer Link, ältere gelten nicht mehr). Eine Einladung gilt nur
  für die Adresse, an die sie ging: Ändert der Inhaber die E-Mail (Tippfehler) oder deaktiviert er den Zugang, verfällt der offene Link —
  die Oberfläche bietet nach einer neuen Adresse gleich eine neue Einladung an.
- **Mein Zugang** (jeder Benutzer): eigene Passkeys hinzufügen, umbenennen, löschen (damit geöffnete Sitzungen auf anderen Geräten enden);
  eigenes Passwort ändern (mit dem aktuellen Passwort oder einer frischen Passkey-Bestätigung); alle eigenen Sitzungen beenden.
  System → „Mein Passwort“ führt dorthin.
- **Nachvollziehbarkeit:** Einträge der Bestellhistorie aus dem Admin (Status, Zahlung, Storno, Reklamation, Druck, Widerruf) tragen den
  Namen des Benutzers (`wer`); „Einstellungen gespeichert von …“ (mit den Bereichen), Anmeldungen (gelungen/fehlgeschlagen, Passkey/
  Passwort), Einladungen, Rollen- und Passwortwechsel stehen im Protokoll (`journalctl -u formsam`) — ohne Passwörter, Tokens oder Schlüssel.
- **Bremsen:** wie beim Admin-Passwort — Passwort- und Passkey-Fehlversuche teilen sich den Zähler (10 je IP in 15 Minuten, dann 429,
  Gesamtbremse 100); eine gültige Sitzung kommt auch aus einer gebremsten IP durch. Eine Passkey-Antwort ohne gültige Challenge zählt
  nicht (geprüft wird dabei nichts). Einladungslinks: 20 Fehlgriffe je IP in 15 Minuten.
  Neue Passkey-Vorgänge: 60 je IP in 15 Minuten. Einladungen: 30 je Inhaber und Stunde.
- **Passkey verloren:** mit E-Mail + Passwort anmelden (Ausweg) und unter „Mein Zugang“ den alten Passkey löschen, einen neuen anlegen.
  Kein Passwort mehr? Ein Inhaber schickt unter Benutzer eine „Neue Einladung“.
- **Inhaber-Zugang verloren** (kein Passkey, kein Passwort, kein anderer Inhaber): Shop stoppen, `node tools/admin-passwort.mjs <neues-passwort>`
  (setzt das Passwort des ersten Inhabers in `admins.json`, aktiviert ihn, beendet seine Sitzungen), Shop starten, anmelden.

## Admin-Passwort

Seit den Admin-Benutzern (oben) ist das „Admin-Passwort“ das Passwort des **Haupt-Inhabers** (erster aktiver Inhaber in `admins.json`). Sein
Hash steht zusätzlich in `settings.adminKeyHash` (für den Kopf `x-admin-key`, ältere Werkzeuge und den Rückweg auf eine ältere Fassung);
`settings.adminsSync` merkt sich den letzten Abgleich. Ändert eine ältere Fassung oder ein Klartext-`adminKey` den Hash, übernimmt der
nächste Start ihn als neues Passwort des Haupt-Inhabers (Protokoll „Admin-Passwort aus settings.json übernommen“). Hat der Haupt-Inhaber
nur Passkeys, steht dort ein Hash ohne Passwort. Das Folgende beschreibt das Verfahren, das dafür weiter gilt.

Gespeichert wird nur ein scrypt-Hash (`settings.adminKeyHash`), nie das Passwort selbst; an den Browser geht weder Passwort noch Hash
(auch nicht im JSON-Backup). Die Admin-Oberfläche hält das Passwort nur im `sessionStorage` des Tabs (ein alter
`localStorage`-Eintrag wird beim Laden entfernt) und schickt es als Kopf `x-admin-key`; der Druckzettel nimmt es nicht mehr als `?k=`.
Ein abgewiesenes Passwort (401/429) behält die Oberfläche nicht — es geht beim Neuladen nicht noch einmal raus; nach der Anmeldung und
beim Abmelden ist auch das Passwortfeld leer.
Der Server prüft es mit scrypt und merkt sich ein richtiges Passwort bis 5 Minuten nach der letzten Anfrage als SHA-256 im Speicher. scrypt rechnet
höchstens zweimal gleichzeitig (der Rest des Threadpools bleibt für Dateien frei); die Admin-Prüfung hat dabei eine eigene kleine
Warteschlange, die vor den Kunden-Anmeldungen drankommt. Je Anschluss (IPv4-Adresse, IPv6-/64; je IPv6-/48 höchstens 12) laufen
höchstens 3 Prüfungen gleichzeitig, weitere warten beim Anschluss — wenige Adressen können die gemeinsame Warteschlange so nicht
füllen, auch nicht mit richtigen Passwörtern. Ist trotzdem alles voll, gibt es 503 „Gerade ist sehr viel los“ (kein Fehlversuch,
die Oberfläche bleibt angemeldet).

`adminKey` in `settings.json` ist danach ein **zufälliger Platzhalter** (`adminKeyPlatzhalter` = SHA-256 davon), kein Passwort: Kehrt man
nach dem Update per git zu einer älteren Fassung zurück, kennt die nur `adminKey` — mit dem Platzhalter bleibt der Admin dort zu, statt
das früher bekannte `formsam-admin` zu nehmen. Wer in der alten Fassung an den Admin muss: Server stoppen, `adminKey` in `settings.json`
von Hand auf ein Passwort setzen, starten. Die neue Fassung übernimmt ein so (oder in der alten Fassung unter System) gesetztes
Passwort beim nächsten Start wieder in den Hash.

- **Neuinstallation** (keine `settings.json`): zufälliges Passwort, steht genau einmal im Protokoll (`journalctl -u formsam | grep Admin-Passwort`).
  Ein bekanntes Standard-Passwort gibt es nicht mehr. Gilt nach einem Update noch eines der früher veröffentlichten (`formsam-admin`,
  `ovju-admin`), meldet der Start das laut und die Übersicht zeigt einen Hinweis, bis es unter System geändert ist; als neues Passwort
  nehmen Admin und `tools/admin-passwort.mjs` sie nicht an.
- **Umstellung:** Steht in `settings.json` noch ein Klartext-`adminKey` (ältere Fassung, Sandbox- und Prüfskripte), wird er beim Start in
  den Hash umgestellt; an seiner Stelle steht danach der Platzhalter — das Passwort bleibt dasselbe.
- **Vergessen / neu setzen:** Shop-Server stoppen, `node tools/admin-passwort.mjs <neues-passwort>` (oder `--zufall`), wieder starten.
  Setzt das Passwort des ersten Inhabers (siehe [Admin-Benutzer](#admin-benutzer-und-passkeys)). Datenordner wie beim Server über `DATA_DIR=…`.
- **Ändern:** jeder Benutzer unter „Mein Zugang“ (mit dem aktuellen Passwort oder Passkey). `adminKey` in `POST /api/admin/settings`
  nimmt der Server nur noch mit dem Kopf-Passwort an (Werkzeuge, Tabs von vor dem Update) — es ändert dann das des Haupt-Inhabers.
- **Bremse:** 10 falsche Passwörter je IP (IPv6: je /64) in 15 Minuten → 429 für diese IP, auch mit richtigem Passwort. Jeder Versuch zählt
  schon beim Start der Prüfung (ein richtiges Passwort gibt den Platz wieder frei) — auch gleichzeitig abgeschickte Versuche kommen also
  nicht darüber hinaus. Liegen insgesamt 100 Fehlversuche im Fenster (verteilter Angriff aus mindestens 10 Netzen), hat jede IP nur noch
  einen Fehlversuch frei — wer sich nicht vertippt, kommt durch.

## Missbrauchsbremsen

Alle Bremsen zählen je IP — IPv6-Adressen auf das /64-Netz gekürzt, IPv4-mapped (`::ffff:1.2.3.4`) wie IPv4 — und liegen im Speicher
(ein Neustart setzt sie zurück). Hinter nginx muss `TRUST_PROXY=1` gesetzt sein (steht in `deploy/formsam.service`), sonst zählt der
Proxy als eine IP für alle.

Speicher: Jede Bremse hat einen eigenen Speicher (je Art höchstens 20 000 Zähler, alle 10 Minuten wird aufgeräumt). Ist eine Art voll,
verdrängt eine neue Adresse den am längsten unbenutzten Zähler, der gerade nicht sperrt; laufende Sperren (Grenze erreicht) und die
Gesamtbremsen werden nie verdrängt. Eine Flut aus vielen Adressen sperrt so weder neue Adressen aus noch hebt sie fremde Sperren auf
(ein verdrängter Zähler unter der Grenze bringt niemandem mehr Versuche, als ihm die Adressen der Flut ohnehin geben). Nur wenn alle
Zähler einer Art gerade sperren, gilt eine neue Adresse dort als gebremst. Zähler mit frei wählbarem Teil (Anmeldung je IP + Konto, „Passwort vergessen“ je Adresse, Registrierung je Adresse)
entstehen erst, wenn die Bremse der IP noch frei ist; eine IP legt also höchstens so viele an, wie ihre IP-Bremse Versuche zulässt
(Anmeldung: 30 je 15 Minuten). Eine Flut aus einer IP setzt deshalb weder die Admin-Sperre noch andere Zähler zurück
(`node tools/test-daten.mjs`: 11 000 Anmeldungen mit immer neuer Adresse). Gleichzeitige Anfragen mit dem richtigen Admin-Passwort
aus einer IP teilen sich die laufende Prüfung (kein zusätzlicher Versuch, keine Selbstsperre).

| Was | Grenze | darüber |
|---|---|---|
| Anmeldung | 10 Fehlversuche je IP + Konto, 30 je IP (15 min); zählt schon beim Start der Prüfung (auch parallel); 60 gelungene je IP (15 min); höchstens 3 Prüfungen je IP gleichzeitig (weitere warten) | 429; das Konto selbst wird nie gesperrt, von anderer IP geht es weiter |
| Passwort ändern / Konto löschen | wie Anmeldung; zusätzlich 5 gelungene Passwortwechsel je Konto/Stunde (Tippfehler und zu kurze neue Passwörter zählen dort nicht) | 429 (Mail „Passwort geändert“: 3 je Adresse/Tag, unbestätigt 1) |
| Registrierung | 5 je IP/Stunde · 3 Konten je Adresse/Tag → 429, kein Konto · 30 Willkommensmails insgesamt/Stunde | darüber entsteht das Konto ohne Willkommensmail (Bestätigungslink im Konto mit „Link erneut senden“) |
| „Link erneut senden“ (E-Mail bestätigen) | 10 je IP, 3 je Konto (15 min) · 30 insgesamt/Stunde | 429 („bitte später noch einmal“) — die Mailmenge wächst nicht mit der Zahl angelegter Konten |
| Passwort vergessen | 3 je Adresse, 10 je IP (15 min) | 200, aber keine neue Mail; die letzten 3 Links bleiben gültig, ein Reset entwertet alle |
| Widerruf | 10 je IP (15 min) → 429; Bestätigung 3 je Adresse/Tag, 30/Stunde (zugeordnete: immer, 5 je Bestellung/Tag) | gespeichert + Admin-Meldung, keine Kundenmail |
| Kasse | 20 neue Kassen je IP/Stunde (PayPal-Zahlung zählt mit) | 429 (eine bezahlte PayPal-Kasse wird nie abgewiesen) |
| Druckdateien (nur alte Shop-Tabs, verworfen) | 4 GB je IP/Stunde — die angekündigte Größe zählt ab Beginn des Uploads (auch gleichzeitige), Abbruch gibt sie frei | 429 |
| Design-Codes | 300 neue je IP/Stunde; ab 5000 insgesamt je Stunde nur noch 30 je IP (bekannte Codes zählen nicht) | 429 |
| PayPal-Einzug | nur bei aktivem PayPal und nur für Zahlungen, die der Shop in den letzten 3 Stunden selbst angelegt hat (`/api/paypal/create`, zählt bei der Kasse; unklare bzw. unterbrochene länger); Zugriffstoken bis zum Ablauf wiederverwendet, jeder Aufruf mit 30 s Zeitlimit. Eine ID, die der Shop nicht (mehr) kennt, wird nie eingezogen, nur bei PayPal nachgefragt: 10 je IP/Stunde, es zählen nur Fehlgriffe (kein Einzug, Nachfrage gescheitert) — Einzug und `/api/checkout` zählen gemeinsam (eine echte Kasse kommt nach dem Einzug immer mit einer bekannten ID zum Checkout) | 400 (aus); unbekannte ID ohne Einzug 404 (Checkout 400), darüber 429 ohne Nachfrage |
| Vorschaubilder / Listen | 600 je IP/Stunde · 30 neue Listen, 600 Änderungen je IP/Stunde | 429 |
| Anfrageformular | 5 je IP/Stunde · 10 je IPv6-/48 · 50 insgesamt/Stunde (nur gültige Anfragen zählen; gefülltes Fallen-Feld → 200 ohne Mail, ohne Eintrag) | 429 mit Hinweis auf die Kontaktadresse |
| Empfehlungscode prüfen (`?ref`) | 300 je IP/Stunde (viele Handys teilen sich eine Mobilfunk-IP; der Browser prüft einen gemerkten Code beim Laden höchstens einmal am Tag nach, beim Öffnen von Warenkorb/Kasse höchstens alle 10 Minuten) | 429 (der Browser behält einen gemerkten Code bzw. merkt einen neuen vorläufig — die Kasse prüft ihn ohnehin) |
| Ungültige Gutschein-/Empfehlungscodes (Code-Raten: Prüfroute, `?ref` an `/e/` und `/von/`, `/api/quote`, Checkout, PayPal-create; **immer**, auch bei ausgeschaltetem Programm — ungültig ist jeder Code ohne aktiven Gutschein bzw. gültigen Partner-Code, auch ein inaktiver Gutschein) | 60 je IP/Stunde · 120 je IPv6-/48 · über 3000 insgesamt/Stunde Warnung im Protokoll, dann 10 je IP. Gültige Codes zählen nie. 60 je IPv4 kann hinter einer Mobilfunk-NAT eng werden — es zählen aber nur **ungültige** Codes | Prüfroute 429; die Kasse wertet **gar keinen Code** mehr aus, auch keinen gültigen Gutschein („Zu viele ungültige Codes …“, gleiche Antwort für jeden Code — sonst ginge das Raten über die Gutscheine weiter; eine bezahlte PayPal-Kasse wird nie gebremst); `?ref` an Teilen-Seiten wird nicht mehr geprüft |
| Gutschein mit Höchstzahl („höchstens n Einlösungen“) | 3 verschiedene E-Mail-Adressen je IP, Code und Stunde (Vorkasse und PayPal-create; wiederholte Klicks und die Vorkasse derselben Kundin zählen nie neu); eine offene Vorkasse-Kasse hält ihren Platz nur 30 Minuten, eine laufende PayPal-Zahlung 2 Stunden ab ihrem Klick (je E-Mail-Adresse ein Platz), ab dem Einzug fest | 429 („… bestell ohne den Gutschein“) |
| Unbekannte Design- und Listen-Codes (`GET /api/design/<CODE>`, `…/thumb` ohne Bild, `/api/list/<CODE>`) | 60 je IP und Art in 15 Minuten (bekannte Codes zählen nie; ein fehlendes Vorschaubild zu einem bekannten Code auch nicht) | 429 |
| Wartungstor (`POST /__wartung`) | 10 Fehlversuche je IP, 30 je IPv6-/48 in 15 Minuten (dann wachsende Pause, siehe Wartungsmodus); ab 300 insgesamt hat jede IP vor der Pause nur noch einen Versuch; scrypt asynchron in der gemeinsamen Prüf-Warteschlange (höchstens 3 je IP gleichzeitig) | 429 mit `Retry-After`; Warteschlange voll → 503 „Gerade ist sehr viel los“ |
| Empfehlungsprogramm: Teilnahme starten/beenden, zustimmen | 10 je IP/Stunde | 429 |
| Auszahlung anfordern | 3 je Konto/Tag, 10 je IP/Stunde (gezählt werden Anforderungen mit gültigen Angaben) | 429 |
| Galerie: Einreichen | 10 je IP/Tag · 5 je Konto/Tag · 60 insgesamt/Stunde (nur gültige zählen) · höchstens 20 wartende/freigegebene je Konto | 429 bzw. 400 („zieh einen zurück“) |
| Galerie: Herzen | nur mit bestätigter E-Mail-Adresse · 300 Klicks je IP, 120 je Konto und Stunde | 403 bzw. 429 |

Normaler Gebrauch bleibt weit darunter (der Konfigurator speichert bei jeder Code-Anzeige ein Design und ein Vorschaubild). Der
Abrufzähler der Design-Codes wird gebündelt höchstens einmal pro Minute gespeichert. Mails an die Kontoadresse übernehmen nur einen
Kontonamen, der wie ein Name aussieht (siehe Kundenkonten), sonst „Hallo!“ bzw. „schön, dass du da bist“.

## Druckdateien (ohne Upload seit 04.12.2026)

- **Die Kasse lädt keine Druckdateien mehr hoch.** Die Bestellung trägt nur die Gestaltung je Position (`lines[i].config`, vom Server
  geprüft wie jede Konfiguration, und den Design-Code). Grund: Keine Datei aus fremder Hand soll auf den Druck-Rechner kommen — eine
  manipulierte STL/3MF könnte eine Lücke im Slicer ausnutzen.
- **Admin → Bestellung bzw. Druckwarteschlange → „⬇ STL erzeugen“** (bei Farbschrift „⬇ 3MF (2 Filamente) erzeugen“): rechnet die Datei im
  Browser des Admins aus der Gestaltung — derselbe Code wie Konfigurator und frühere Kasse (`model-builder.js exportModel`, Worker), Name
  `<Bestellnummer>-modell-<n>-<produkt>.stl|3mf`. Positionen ohne Gestaltung (Altbestand vor den Warenkörben) laden weiter die damals
  hochgeladene Datei (`/orders/<ID>/modell-…` mit Admin-Kopf); ältere Bestellungen behalten ihre Dateien.
- `/complete` stellt die Rechnung ohne Dateiprüfung aus (`filesComplete: true` ab dem Abschluss, Feldname historisch).
- `PUT /api/order/<ID>/stl/<i>` bleibt für Shop-Tabs von vor der Umstellung: nur mit `x-order-key` (sonst 404), höchstens 190 MB
  (`MAX_STL`, 413) und 4 GB je IP und Stunde (429); der Körper wird gelesen und **verworfen**, Antwort 200 — gespeichert wird nichts.
  Kann nach einer Übergangszeit entfallen.
- **Abgebrochene Kassen** (ohne Abschluss, Rechnungsnummer, Zahlung/PayPal, Status „neu“, ohne Admin-Eingriff) werden nach **14 Tagen**
  samt Ordner gelöscht („🧹 Abgebrochene Kasse …“) — beim Start und dann stündlich; liegen dort noch Druckdateien aus der Zeit vor der
  Umstellung, gehen sie schon nach 48 Stunden (unter 5 GB frei: nach 1 Stunde). Alles mit Beleg, Zahlung oder Bearbeitung bleibt.

## Daten, Sicherung und defekte Dateien

`settings.json`, `users.json`, `sessions.json`, `admins.json`, `admin-sitzungen.json`, `designs.json`, `lists.json`, `paypal-captures.json`, `auszahlungen.json`, `empfehlung-codes-alt.json` (Empfehlungsprogramm) und `paypal-unklar.json` (laufende, unterbrochene und unklare PayPal-Einzüge, siehe `/api/paypal/*`; die beiden zuletzt genannten beschädigt → beiseitegelegt mit Warnung, kein Startabbruch) werden atomar geschrieben
(Temp-Datei + Umbenennen) und je Datei nacheinander — ein Absturz oder zwei gleichzeitige Anfragen hinterlassen nie eine halbe Datei.

Ist beim Start eine dieser Dateien vorhanden, aber beschädigt oder nicht lesbar, **startet der Shop nicht** (Meldung „❌ Start
abgebrochen: … ist beschädigt“ im Protokoll; mit systemd `Restart=always` wiederholt sich das laut im Journal). So läuft er nie still
mit leeren Konten oder Standard-Einstellungen weiter und überschreibt nichts. Abhilfe: Datei aus der täglichen Sicherung
`/var/backups/formsam` (14 Tage) zurückholen oder von Hand reparieren (`node -e "JSON.parse(require('fs').readFileSync('data/users.json','utf8'))"`
zeigt die Stelle), dann neu starten. Ausnahme `sessions.json` (nur Anmeldungen): wird als `sessions.json.defekt-<Zeit>` beiseitegelegt,
alle melden sich neu an; ebenso `admin-sitzungen.json` (Admins melden sich neu an), `galerie.json`/`galerie-likes.json` (der Shop läuft ohne
Galerie weiter), `vasen-adressen.json` (Adressen der Produktseiten; die aktuellen Adressen entstehen neu, nur Weiterleitungen alter Adressen
fehlen dann) und `empfehlung-sperren.json` (nur der Sperrvermerk gelöschter Konten fehlt dann). Eine beschädigte `orders/<ID>/order.json` erscheint als Hinweis in der Admin-Übersicht.

## Starten

```bash
node server.js          # → http://localhost:4488
```

| Route | Zweck |
|---|---|
| `/` | Landingpage + Konfigurator; ausgeliefert ohne HTML-Kommentare (`lib/startseite.js ohneHtmlKommentare` — script/style bleiben unberührt, die Doku bleibt im Quelltext) und mit den Kerninfos schon im HTML (`kerninfoEinsetzen`: Hero „Vasen ab …“, Preis des Konfigurators für die Startgestaltung, Lieferzeit, Liefergebiet, Kontaktadresse, Steuerzeile, PayPal, Telefon/Erreichbarkeit nur mit Häkchen, Download-Schalter — Werte aus `server.js startseiteWerte` über `preisRegelStand` und `pricing.js`, also dieselben wie im Browser); Canonical und Vorschau-Adressen (og:url, og:image, twitter:image) aus der öffentlichen Shop-Adresse (leer/lokal → `https://www.formsam.com`), dazu JSON-LD: OnlineStore (@id `#organisation`) aus den Firmendaten — Anschrift/Telefon/E-Mail nur, wenn eingetragen und kein Platzhalter; founder = Inhaber laut Impressum; contactPoint mit der Kontaktadresse (Antwortadresse), Telefon nur mit „Telefon zeigen“; sameAs nur volle https-Profiladressen ohne Kurzlinks (pin.it, youtu.be, fb.com); areaServed Deutschland — und WebSite; die FAQPage steht nur auf `/faq`; bewusst kein Product/Offer (die Preise hängen von der Gestaltung ab; Product/Offer tragen die Produktseiten). ETag aus dem Ergebnis (wechselt auch, wenn eine Aktion beginnt oder endet) |
| `/robots.txt`, `/sitemap.xml` | vom Server aus der öffentlichen Adresse: gesperrt sind `/admin`, `/orders/`, `/api/admin/`, `/api/auth/` (Preise, Farben, Texte, JS, CSS bleiben frei); Sitemap = Startseite, `/vasen` mit allen Produkt- und Set-Seiten, `/lampen` (solange Lampenschirme bestellbar sind), `/faq` und sechs Rechtsseiten (mit `/mitmachen`); nicht `/entwuerfe` (liefert die Startseite mit Canonical /) und nicht `/uhren` (noindex), Teilen- und Ersteller-Seiten nicht (noindex). Im Wartungsmodus `Disallow: /` |
| `/llms.txt` | Kurzbeschreibung für Sprachmodelle (Markdown, text/plain, no-cache, `lib/seiten.js llmsText`, Werte aus `server.js llmsDaten`): „Vasen ab …“ ohne Aktion, bei laufender Aktion deren ab-Preis nur mit dem niedrigsten Preis der letzten 30 Tage (nie der Aktionsname), Größenaufschlag im Wortlaut des Konfigurators („Bis zum Volumen einer 15 cm hohen Vase mit 100 % Breite kein Größenaufschlag, darüber anteilig …“), Aufpreise > 0, Mengenrabatt (läuft eine Aktion ohne „Mengenrabatt zusätzlich“: „(nicht zusätzlich zu Aktionspreisen)“), Steuerzeile, Versand, Liefergebiet, Lieferzeit, Zahlarten (PayPal nur, wenn aktiv), Material und Pflege, Kontakt (Telefon nur mit „Telefon zeigen“), „Fertige Entwürfe“ (`/vasen` und alle Vasen- und Set-Seiten, ohne Preise), Lampenschirme mit „ab“-Preis (solange bestellbar), Links auf Startseite, FAQ und Rechtsseiten; mit Datum und „maßgeblich sind die Angaben im Shop“. Im Wartungsmodus 503 |
| `/lampen` | Lampenschirme aus dem 3D-Drucker — Konfigurator mit Preis und Warenkorb, dazu ein Anfrageformular; ist das Produkt abgeschaltet, nur die Anfrage und noindex (siehe [Lampenschirme](#lampenschirme-lampen)) |
| `/vasen`, `/vasen/<slug>`, `/sets/<slug>` | Produktseiten der formsam-Entwürfe und Sets (Server-HTML, Preis wie die Kasse, Maße, Product/Offer; 301/410/404, siehe [Produktseiten](#produktseiten-vasen-vasenslug-setsslug)) |
| `/admin` | Admin: Bestellungen, Status, Einstellungen (Anmeldung mit Passkey oder E-Mail + Passwort, siehe [Admin-Benutzer](#admin-benutzer-und-passkeys)); `/admin?einladung=…` = Einrichtung über einen Einladungslink |
| `/impressum`, `/datenschutz`, `/agb`, `/widerruf`, `/versand`, `/mitmachen` | Rechtsseiten, aus den Einstellungen gerendert (`lib/legal.js`); `/mitmachen` = Teilnahmebedingungen Galerie + Empfehlungsprogramm |
| `/api/pricing`, `/api/quote` | Preise, Rabatte, Lieferzeit/Liefergebiet (Server = einzige Preisquelle); `/api/pricing` liefert während einer Aktion unter `preisHistorie` die Momentaufnahmen für den 30-Tage-Tiefstpreis und unter `sets`/`setEntwuerfe` die Sets mit Preisregel samt Vergleichsschlüssel je Entwurf (Warenkorb); `/api/quote` antwortet mit `sets`, `setRabatt` und `lines[].setOff` |
| `/api/admin/set-vorschau` | Admin: Setpreis-Vorschau `{ eintraege, preis }` → `{ einzeln, setpreis, ersparnis, aktion }` (bzw. `fehlt`, `ungueltig`) über `computeTotals` mit genau diesem Set |
| `/api/checkout` + `/complete` | Warenkorb-Bestellung anlegen (Antwort mit `accessKey`), Rechnung erzeugen — ohne Druckdateien (seit 04.12.2026, siehe [Druckdateien](#druckdateien-ohne-upload-seit-04122026); `/api/order/<ID>/stl/<i>` nimmt nur noch alte Shop-Tabs an und verwirft) — `/complete` nur mit Header `x-order-key`. Pflicht: `beschaffenheit: true` (Vereinbarung Wasser/Standfestigkeit) und `expectedTotal` (angezeigter Gesamtbetrag — weicht er ab, 409 `code: 'preis'`; Kassen-Tabs ohne `kasseStand: 3`, also von vor den Set-Preisen bzw. der Versandregel „Freigrenze vor Gutschein“, bekommen dann „bitte lade die Seite neu“), 1–20 Positionen, keine aus dem Shop genommene oder unbekannte Farbe, Konfiguration wie im Konfigurator (sonst 400 mit Hinweis auf die Position), PLZ nach dem Liefergebiet (Deutschland: 5 Ziffern; Fehler je Feld mit `feld`), Zahlart `vorkasse` oder `paypal` (dieselbe PayPal-Zahlung noch einmal: die noch offene Bestellung dazu kommt zurück, nur für dieselbe E-Mail-Adresse). `GET /api/order/<ID>/stand` (mit `x-order-key`) → `{ abgeschlossen, storniert }` für die Kasse nach einem Abschluss ohne Antwort. Design-Codes der Zeilen werden gespeichert (`lines[].code`). Eine nie abgeschlossene Kasse hält ein Guthaben nur 2 Stunden fest (gegenüber derselben E-Mail-Adresse gar nicht, Nachprüfung beim Abschluss). Druckdateien siehe [Uploads](#druckdateien-uploads) |
| `/orders/<ID>/rechnung.html?k=…` | Rechnung, Gutschrift, Stornorechnung (auch `.pdf`, siehe [PDF](#rechnungen-und-rechtstexte-als-pdf)), Modelldateien — nur mit Zugriffsschlüssel oder Admin-Header (Altbestand ohne Schlüssel wie bisher) |
| `/api/paypal/*` | PayPal-Order anlegen/einziehen (aktiv, sobald Zugangsdaten hinterlegt). `create` prüft vorher alles wie der Checkout und garantiert den Preis ab dem Klick; lehnt der Checkout nach dem Einzug trotzdem ab, wird automatisch erstattet (sonst Admin-Mail + Hinweis in der Übersicht). Jede PayPal-Zahlung gilt für **eine** Bestellung: verbrauchte und erstattete IDs bleiben in `paypal-captures.json` (gekürzt werden nur Einzüge ohne Bestellung, höchstens 500), dazu kennt der Server jede `paypalOrderId` aller Bestellungen. Beim Einzug wie bei der Nachfrage (ID nicht im Speicher) zählt **der Einzug selbst**, nicht die Order (`paypalEinzugAus`: `captures[0]` COMPLETED oder PENDING, keine Erstattung — PayPal meldet die Order auch bei einem abgelehnten Einzug, etwa vom Betrugsfilter, und nach einer Erstattung als COMPLETED). Der Einzug bittet mit `Prefer: return=representation` um die vollständige Antwort (PayPal-Standard ist die kurze ohne Einzug); meldet PayPal die Order trotzdem als COMPLETED ohne Einzug in der Antwort, fragt der Shop nach wie nach einem Zeitlimit — „abgelehnt“ gilt nur, wenn PayPal einen Einzug meldet, der nicht gilt. Einzug DECLINED/FAILED bzw. erstattet oder `INSTRUMENT_DECLINED` → 502 `code: 'abgelehnt'` „PayPal hat die Zahlung abgelehnt – es wurde nichts abgebucht …“, nichts in `paypal-captures.json`, die ID ist verbraucht (404) und die Reservierung von Guthaben bzw. Gutschein gelöst. Andere 4xx (bzw. kein Zugriffstoken — dann geht nichts an PayPal) → 502 `code: 'fehler'` „… es wurde nichts abgebucht“. Bei **5xx, Zeitlimit/Netzfehler** oder unlesbarer Antwort fragt der Shop immer nach (`verifyPaypalCapture`); bleibt es unklar → 502 `code: 'unklar'` (nie „versuch es noch einmal“ — die Kasse zieht dieselbe ID erneut ein, siehe Kasse), die ID bleibt einziehbar, die Reservierung fest, und der Shop bekommt einen Hinweis in der Übersicht (`paypalHinweise`: „Einzug unklar … bitte in deinem PayPal-Konto nachsehen“) und einmal je Zahlung eine Mail „❓ PayPal-Einzug unklar“ mit PayPal-ID, Betrag und Kundschaft (`adminPaypalUnklar`). Zu einer solchen ID sagt der Shop danach nie „es wurde nichts abgebucht“, bis ein weiterer Einzug bzw. die Nachfrage es klärt (eingezogen oder abgelehnt; spätestens nach 30 Tagen): Ihre Preisgarantie wird nicht nach 3 Stunden aufgeräumt (kein 404), lehnt PayPal einen weiteren Versuch ab (401, anderer 4xx, kein Zugriffstoken), fragt der Shop nach statt „fehler“ zu melden (offen → wieder `unklar`, der Hinweis bleibt), und eine neue Gutschein-Prüfung gibt es nicht (der erste Versuch kann durch sein). Der Stand samt Preisgarantie liegt in `data/paypal-unklar.json` (gespeichert, bevor die Kasse die Antwort bekommt) und übersteht so einen Neustart — Hinweis, feste Reservierung und Einzug gehen danach weiter; geklärt nach Ablauf der Garantie gilt sie ab dann für den Checkout neu. **Jeder Einzug** steht schon **vor** dem Aufruf bei PayPal dort (`laeuft`, mit Preisgarantie, Kundschaft, Betrag und Zeitpunkt des Versuchs; nicht speicherbar → kein Einzug, „fehler“) und wird nach einem eindeutigen Ergebnis wieder entfernt: Ein **Neustart mitten im Einzug** (Update) macht ihn so nicht unbekannt, sondern „unterbrochen“ — beim Start wie unklar zurückgeholt (Protokoll „Einzug durch den Neustart unterbrochen“, Hinweis „Einzug durch einen Neustart des Shops unterbrochen“, feste Reservierung, Preisgarantie; die Mail kommt erst, wenn auch ein weiterer Versuch unklar bleibt), und die Kasse zieht dieselbe ID wieder ein (`ORDER_ALREADY_CAPTURED` → Nachfrage → bezahlt). Das Aufräumen der Preisgarantie überspringt laufende Einzüge. **Nachfrage im Hintergrund:** Alle 10 Minuten fragt der Shop für unklare bzw. unterbrochene Einzüge, deren letzter Versuch mindestens 10 Minuten her ist, bei PayPal nach (höchstens 3 je Lauf, gescheitert → nächster Lauf; `paypalUnklarKlaeren`): eingezogen → in `paypal-captures.json` (Preisgarantie ab dann neu; mit offenem Tab schließt die Kundin über „Zahlung prüfen“ ab, sonst Mail „⚠️ PayPal-Zahlung ohne Bestellung (Einzug geklärt)“ und nach 15 Minuten der Hinweis „gehört zu keiner Bestellung“); abgelehnt → ID verbraucht, Reservierung gelöst; sicher kein Einzug (PayPal 404 bzw. Order CREATED/APPROVED/VOIDED ohne Einzug) → Hinweis weg, die Reservierung zählt wieder wie vor dem Einzug (für die Kundin selbst frei, für andere bis 2 Stunden nach dem Klick), die ID bleibt einziehbar, solange die Preisgarantie läuft — ein späterer Einzug prüft Gutschein und Guthaben wieder normal. Im Admin hat der Hinweis die Aktion **„Bei PayPal prüfen“** (`POST /api/admin/paypal-pruefen { id }`, jeder Admin, Protokollzeile mit dem Benutzer): dieselbe Nachfrage sofort, Ergebnis als Meldung — eingezogen bzw. abgelehnt gilt sofort, „kein Einzug“ aber wie im Aufräumen erst 10 Minuten nach dem letzten Versuch: vorher (`frueh`) „PayPal kann den Einzug aber noch bearbeiten … Bitte in ein paar Minuten noch einmal prüfen“, Hinweis und Vermerk bleiben (ein Einzug, der bei PayPal länger braucht als das Zeitlimit, steht so lange noch als APPROVED da — sofort freigegeben, sagte „Zahlung prüfen“ danach „nichts abgebucht“, und PayPal buchte trotzdem ab); ist PayPal nicht erreichbar, darf der **Inhaber** nach einem Blick in sein PayPal-Konto „nicht abgebucht – freigeben“ (Bestätigung in der Zeile; `freigeben: true`, sonst 403 `code: 'rolle'`) — ebenfalls erst 10 Minuten nach dem letzten Versuch, vorher `frueh` „Freigeben geht erst 10 Minuten nach dem letzten Einzugsversuch …“ (bis dahin steht im PayPal-Konto womöglich noch nichts, obwohl PayPal noch bucht). 422 `PREVIOUS_REQUEST_IN_PROGRESS`/`ORDER_COMPLETION_IN_PROGRESS` beim Einzug heißt wie `ORDER_ALREADY_CAPTURED` nie „nichts abgebucht“: Nachfrage, bleibt es offen → `unklar`. **Unbekannte ID** (nie angelegt, Preisgarantie abgelaufen, abgelehnt, Neustart ohne Vermerk): nie ungeprüft „es wurde nichts abgebucht“ — der Shop fragt bei PayPal nach (gebremst, siehe Bremsen): eingezogen → im Capture-Speicher, 200, der Checkout rechnet dann ohne Preisgarantie neu wie bei Vorkasse (Betrag gegen den neuen Preis, Höchstzahl und Guthaben gegen die festen Einlösungen — passt etwas nicht, wird automatisch erstattet; überbucht wird nichts); sicher nicht eingezogen → 404 wie bisher; Nachfrage gescheitert → 502 `code: 'unklar'`. Eine ID, die schon an einer Bestellung hängt, gilt als eingezogen (200, der Checkout antwortet mit der Bestellung bzw. 400). Gutschein mit Höchstzahl bzw. Guthaben, der inzwischen vergeben ist → 409 `code: 'gutschein'` ohne Aufruf bei PayPal (siehe „Versand, Gutscheine, Guthaben“). **PENDING** (PayPal prüft noch, Grund aus `status_details.reason`): Einzug mit `status`/`grund` gespeichert, Antwort `ausstehend: true`, die Bestellung entsteht mit `paymentStatus: 'offen'` und `paypalAusstehend: { grund, seit }` (siehe Admin → Bestellungen, „PayPal prüft noch“) |
| `/api/auth/verify`, `/api/auth/verify-resend` | E-Mail-Adresse des Kontos bestätigen (Token aus der Mail + Anmeldung) bzw. Link erneut senden |
| `/api/widerruf` | Widerrufsfunktion (Eingangsbestätigung per Mail, Eintrag in `data/widerrufe.json`) |
| `/api/anfrage` | Anfrageformular („Farbe anfragen“, „Individuelles Angebot“): Meldung an den Shop, Eintrag in `data/anfragen.json` — keine Mail an die Kundin (siehe [Anfragen](#farben-lieferzeit-auf-anfrage-und-anfragen)) |
| `/api/empfehlung/<CODE>`, `/api/auth/empfehlung…`, `/api/admin/empfehlung…` | Empfehlungsprogramm: Code-Prüfung für `?ref` (gültig, Anzeigename, Rabatt, mit Aktion), Konto (Teilnahme, Zustimmung, Auszahlung), Admin (Einstellungen, Freischalten, Ändern, Beenden, Mail, Auszahlungen; siehe [Empfehlungsprogramm](#empfehlungsprogramm-empfehlen--verdienen)) |
| `/entwuerfe`, `/e/<id>`, `/von/<Kennung>`, `/api/galerie…` | Entwürfe zum Nachbestellen: Startseite mit Sprung zum Bereich, Teilen-Seite (Vorschau für soziale Netzwerke → `/?entwurf=<id>`, mit gültigem persönlichem Link des Erstellers `&ref=`), Ersteller-Seite (→ `/?von=<Kennung>`), Liste/Herzen/Einreichen (siehe [Entwürfe zum Nachbestellen](#entwürfe-zum-nachbestellen-galerie)) |

**Auslieferung:** Text-Dateien (HTML, CSS, JS, JSON, SVG, Manifest), Startseite und Rechtsseiten packt der Shop einmal mit gzip (Stufe 9)
und Brotli (Qualität 11, sofern `node:zlib` es kann) und hält sie im Speicher (Schlüssel Pfad + Änderungszeit + Größe bzw. Inhalt;
Brotli rechnet im Hintergrund nacheinander, bis dahin geht gzip raus). Ausgeliefert wird je `Accept-Encoding` (q-Werte zählen,
`gzip;q=0` = ungepackt) mit `Content-Length` und `Vary: Accept-Encoding`; jede Fassung hat ihr eigenes ETag (`…-gz`, `…-br`),
`If-None-Match` darf Listen und schwache ETags (`W/…`) enthalten. three.js z. B.: 1,27 MB → 257 kB (gzip) bzw. 201 kB (Brotli).
HTTP/2 schaltet nginx ein (`deploy/nginx-formsam.conf`, Kommentar oben: auf Ubuntu 24.04/nginx 1.24 `listen 443 ssl http2;`).

### Testinstanz neben dem Live-Shop

Port und Datenordner lassen sich per Umgebungsvariable umbiegen — so läuft eine abgeschottete Kopie, ohne die echten
Bestellungen, Kunden oder Einstellungen anzufassen:

```bash
mkdir -p tmp-tests/sandbox/data tmp-tests/sandbox/orders
PORT=4490 DATA_DIR=tmp-tests/sandbox/data ORDERS_DIR=tmp-tests/sandbox/orders node server.js
```

`DATA_DIR` enthält `settings.json`, Admin-Benutzer und -Sitzungen, Preis-Historie, Konten, Sessions, Designs, Listen, Widerrufe, Anfragen, Auszahlungen (Empfehlungsprogramm), Galerie-Einträge, Herzen und -Bilder und das Mail-Protokoll, `ORDERS_DIR` die
Bestellordner (`tmp-tests/` ist nicht im Git). Ein leerer Ordner startet mit den Standard-Einstellungen (Mail aus) und einem
zufälligen Admin-Passwort, das einmal im Protokoll steht; wer ein bestimmtes will, legt vorher `settings.json` mit
`{"adminKey": "…"}` an (wird beim Start in einen Hash umgestellt). Wer echte Einstellungen kopiert (`cp data/settings.json …`), schaltet dort vorher den
Mail-Versand aus und leert die PayPal-Zugangsdaten — sonst verschickt die Testinstanz echte Mails.

## Eingaben & Schutz

- **Eingaben** (`lib/eingaben.js`): jede Eingabe wird vor einem regulären Ausdruck in der Länge begrenzt, geprüft wird nur linear
  (kein Ausdruck mit verschachtelten Wiederholungen — ein einzelner Request konnte vorher den ganzen Server minutenlang blockieren).
  Konfigurationen (neue Design-Codes, Angebot, PayPal, Kasse): bekannte Formen, Muster, Schriften, Gravur-Stile, Ränder und Verläufe,
  Zahlen in den Grenzen der Regler (inkl. früherer Reglergrenzen), Gravur ≤ 40 Zeichen, Farbname ≤ 80, `colorHex` nur `#rrggbb`,
  die Farbe muss es geben. Die Tabellen spiegeln `public/js/geometry.js` — neue Muster/Formen/Schriften dort **und** in
  `lib/eingaben.js` eintragen (`node tools/test-eingaben.mjs` meldet Abweichungen).
- **Fehlerantworten**: kaputtes JSON, leerer Body oder `null` → 400 „Ungültige Anfrage“. Eigene Schlüssel `toString`/`valueOf` fallen
  beim Lesen jedes Anfrage-JSONs weg (`jsonAusAnfrage`) — ein Feld wie `{"toString":1}` gibt so einen Eingabefehler statt 500. Zu großer Body → 413 mit Antwort (der Rest
  wird noch angenommen und verworfen); unbekannte `/api/…`-Adressen → 404 als JSON; Seiten und Dateien nur per GET/HEAD (sonst 405
  mit `Allow`). Alle `/api/…`-Antworten tragen `Cache-Control: no-store`.
- **404-Seite**: Seitenaufrufe auf unbekannte Adressen bekommen eine kleine Seite im formsam-Look (Link zum Shop, Impressum/Datenschutz),
  Bilder/Skripte weiter einen kurzen Text-404. `/Impressum`, `/impressum.html` usw. leiten per 301 auf die Rechtsseite. Der Service
  Worker beantwortet keinen Seitenaufruf aus einer gespeicherten Hülle: Seiten gehen ans Netz, offline kommt die Offline-Seite.
- **Schutz-Kopfzeilen** (server.js, jede Antwort): `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`
  (Belege: `no-referrer`), `X-Frame-Options: SAMEORIGIN`, `Content-Security-Policy: frame-ancestors 'self'; base-uri 'self'; object-src 'none'`.
  **Bewusste Grenze:** keine `script-src` — Shop und Admin nutzen Inline-Skripte, Inline-Handler (`onclick`) und Worker; eine
  Skript-Richtlinie bräuchte erst deren Umbau. HSTS (`max-age=31536000`, ohne `includeSubDomains`) setzt nginx
  (`deploy/nginx-formsam.conf`), weil es nur über HTTPS gilt.
- **Ausgabe im Browser**: Namen, Adressen, Notizen, Gravurtexte, Listen- und Farbnamen kommen nur maskiert (`esc`/`textContent`) ins
  HTML; Farbwerte nur geprüft (`#rgb`/`#rrggbb`) in `style`-Attribute.
- **Dateirechte**: der Shop startet mit `umask 077` (systemd: `UMask=0077`) — neue Dateien in `data/` und `orders/` sind 0600, Ordner
  0700. Beim Start schränkt er außerdem die Ordner `data/`, `data/thumbs` und `orders/` selbst auf 0700 ein (nur diese Ordner, kein
  rekursives chmod; steht einmal im Protokoll): ältere Dateien darin behalten ihre Rechte, sind für andere Benutzer aber nicht mehr
  erreichbar. Wer auch die Dateien selbst angleichen will (optional, als root, Pfade anpassen):
  `chmod -R go-rwx /srv/formsam/data /srv/formsam/orders`.

## Marke & Brand-Assets

Name immer klein: **formsam**. Leitfaden (Schreibweise, Claim, Tonalität, Farben, Schriften, Schutzraum, Mindestgrößen):
[docs/marke.md](docs/marke.md). Die Logo-Dateien liegen fertig in `public/img/brand/`:

| Datei | Wofür |
|---|---|
| `formsam-logo.svg` | Wort-Bild-Marke (Vasen-Zeichen + Schriftzug + Grundlinie), Schrift in Tinte — auf hellen Flächen |
| `formsam-logo-hell.svg` | dieselbe Marke mit cremefarbener Schrift — auf dunklen Flächen |
| `formsam-zeichen.svg` | Bildzeichen allein (Vase aus 5 Druckschichten) — ab 16 px |
| `formsam-schriftzug.svg` | Schriftzug allein |
| `favicon.svg`, `favicon-32.png`, `../../favicon.ico` | Zeichen mit breiteren Fugen für Tab und Lesezeichen |
| `formsam-mail.png` | Logo für E-Mails (440 px breit, eingebunden mit `width="220"`) |
| `og.jpg` | Social-Vorschau 1200 × 630 (Open Graph / Twitter Card) |

Home-Screen-Icons: `public/img/icons/` (apple-touch-icon, icon-192, icon-512, icon-maskable-512).
Bewegung: In der Story „Über formsam“ wird das Bildzeichen beim ersten Hereinscrollen einmal von unten nach oben „gedruckt“, sobald
das Zeichen selbst zu ≥ 90 % im Bild steht (`public/js/ss-bilder.js druckZeichen` setzt `.ss-b-drucken`, auf allen Breiten; früher `studio.js` mit `.printing`, gelöscht am 05.12.2026) — ein
kleiner Druckkopf fährt jede der fünf Schichten abwechselnd nach rechts und nach links ab, die Schicht wächst hinter der Düse
(knapp 3 s, nur `transform`/`opacity`/`clip-path`, `public/css/studio.css` Keyframes `sm-*`; Zeitplan und Prüfung:
`node tools/check-story-druck.mjs`, neu erzeugen mit `--css`). Ladeanzeige und Druck-Pille im Konfigurator bauen es im Kreis
genauso Schicht für Schicht auf (`fs-print1…5`). Bei reduzierter Bewegung und ohne JavaScript steht das Zeichen sofort vollständig.
Interne Kennungen (`localStorage`-Schlüssel `ovju-*`, Events `ovju:*`, `window.__ovju`, Design-Code-Format) heißen aus
Kompatibilitätsgründen weiter so — für Kundschaft sind sie unsichtbar.

## Struktur

```
server.js                  Node-HTTP-Server (Port 4488, keine Dependencies)
lib/
  legal.js                 Rechtsseiten (Impressum, Datenschutz, AGB, Widerruf, Versand) aus den Einstellungen
  produkthinweise.js       Produkthinweise und Wortlaut der Kassen-Häkchen (Vasen, Lampenschirme) je Fassung (Rechnung, order.json)
  mailer.js                SMTP-Versand, Warteschlange + Outbox-Protokoll (data/mail-outbox.json, Inhalte in data/mail-outbox/)
  mail-templates.js        E-Mail-Vorlagen im formsam-Look
  pdf.js                   PDF-Kern: Seiten, Text, Vektorgrafik, eingebettete Teilmengen-Schriften (ohne Fremdpakete)
  html-pdf.js              PDF-Satz: Beleg-HTML bzw. Druckfassung der Rechtstexte → A4-PDF (belegPdf, legalPdf), streng
  pdf-fonts/               Inter und Fraunces als feste Schnitte für die PDFs (OFL, LIESMICH.md)
  eingaben.js              Eingabeprüfung (E-Mail, Konto, Konfiguration, Farben) — linear, ohne ReDoS
  lieferfrist.js           Lieferzeit, Fristbeginn, Zahlungsfrist (14 Tage) und Nachfrist — eine Quelle für AGB, Mails, Rechnung, Kasse
  empfehlung.js            Empfehlungsprogramm: Einstellungen, Codes, Provision je Position, Status aus der Bestellung, Summen (ohne Server-Zustand)
  finanzen.js              Financial Deep Dive: P&L je Position und Zeitraum, Kostensätze (settings.finanzen), CSV (ohne Server-Zustand)
  galerie.js               Entwürfe-Galerie: Texte und Bilder prüfen, öffentliche Felder, Sortierung, Teilen-Seite /e/<id>, Wortlaut des Häkchens
  startseite.js            Startseite: settings.startseite (Vorgaben, Prüfung, öffentliche Sicht für /api/startseite); Auslieferung
                           (ohneHtmlKommentare, kerninfoEinsetzen, sameAsAdressen)
  seiten.js                Eigene Seiten /faq und /uhren, Seitenrahmen rahmen() (auch für die Produktseiten), /llms.txt (llmsText)
  lampen-seite.js          /lampen „Lampenschirme aus dem 3D-Drucker“: Gerüst und Texte, mit Preis und Warenkorb nur, wenn bestellbar, Maße aus KENNWERTE der Geometrie (kennwerte)
  produktseiten.js         HTML und JSON-LD der Produktseiten /vasen, /vasen/<slug>, /sets/<slug>
  vasen-masse-worker.js    Maße der Produktseiten (Ø, Öffnung aus buildModel) im Hintergrund-Thread
  webauthn.js              Passkeys für den Admin: CBOR, COSE → JWK (ES256/EdDSA/RS256), Prüfung von Registrierung und Anmeldung (nur node:crypto)
public/
  index.html               Landing + Konfigurator
  css/style.css            Design (warm-minimal, Fraunces/Inter lokal)
  js/geometry.js           Parametrische Geometrie für Vase & Eierbecher (manifold, mm)
  js/model-worker.js       Hintergrund-Thread: rechnet Modell, Druck-Ampel und Druckdateien (Seite bleibt bedienbar)
  js/model-builder.js      Planer dazu: „neuester Stand gewinnt“, Ladeanzeige, Rückfall auf die Seite ohne Worker
  js/printcheck.js         Kennzahlen der Druck-Ampel (Überhang, Silhouette)
  js/font.js               Gravur-Schrift (typeface.json → Glyphen), auch im Worker ladbar
  js/exporter.js           Binärer STL-Export
  js/app.js                3D-Szene, UI, Entwurf, Bedienhilfen
  js/groessenvergleich.js  Größenvergleich: Skizze Person + Vase als SVG, Hüllkurve aus dem Modell (rein, ohne DOM/three.js)
  js/pricing.js            Preislogik des Browsers — dieselbe Regel wie der Server (der lädt sie für den Aktions-Bezugspreis, Prozent-Rabatte und Set-Rabatte mit)
  js/lampen-produkt.js     Lampenschirm als Produkt: Preis, Gewicht, Druckzeit, Bezeichnungen (rein; Shop, Server, Admin)
  js/druck-schaetzung.js   Druckzeit/Filament je Position — eine Schätzung für Admin (Druckwarteschlange) und lib/finanzen.js
  js/admin/finanzen.js     Admin-Bereich „📈 Financial Deep Dive“ und Schalter „nicht in der Auswertung“ im Bestell-Drawer
  js/cart.js, js/auth.js   Warenkorb und Kasse bzw. Kundenkonto
  js/anfrage.js            Anfrageformular („Farbe anfragen“, „Individuelles Angebot“)
  js/empfehlung.js         Empfehlungsprogramm im Shop: ?ref merken (mit Rabatt), Rabatt-Code für die Kasse, „Empfohlen von …“ in Warenkorb/Kasse, Abschnitt im Konto (drei Stufen, Zustimmung), „Mit formsam Geld verdienen“
  js/admin/empfehlung.js   Admin-Bereich „Empfehlungen“ (Einstellungen, Person freischalten, Dialog #dlg-partner, Teilnehmer, Auszahlungen) und Herkunft/Provisionen im Bestell-Drawer
  js/galerie.js            Entwürfe zum Nachbestellen: Karten, Herz, Teilen, Detail, Einreichen, „Meine Entwürfe“ im Konto
  js/galerie-regel.js      „Position = Galerie-Entwurf?“ — gemeinsame Vergleichsregel für Browser und Server
  js/designcode.js, js/lists.js   Design-Codes und Listen (Links ?d= / ?l=)
  js/mobile.js                    Handy-Bedienung des Konfigurators (Reiter, Wischen, Andocken, Preisleiste, Vollbild)
  (gelöscht 05.12.2026)           alte Handy-Startseite und Render-Skripte (js/studio.js, js/mobile-home|sheet|preview|patterns.js, js/surface-*.js,
                                  js/studio-scene.js, js/editorial-scenes.js, css/mobile.css) — mit Julians OK gelöscht, im Git bis Commit c122918
  js/startseite.js, js/ss-*.js    Startseite auf allen Breiten (Kopf, Menü-Blatt, Suche, Fuß, Plätze; Bereiche), Daten js/startseite-daten.js;
                                  js/ss-handy-konfigurator.js nur unter 701 px (Weiter-Knöpfe, Leisten, Ankunft)
  css/startseite*.css             Startseite: Designsystem/Kopf/Fuß, Dialoge, Szenen, Konfigurator, Designs, Vertrauen — je ein Block bis 700 px
  js/admin/startseite*.js         Admin-Bereich „Startseite“ (settings.startseite)
  lampen/                  Lampenschirme: lampen.css, js/lampen-geometrie.js (Katalog, Netz, Druckprüfung, STL — rein), js/lampen-3d.js (Bühne),
                           js/seite.js, js/schirm-arbeiter.js, js/schirm-bilder.js, js/anfrage.js, img/ (3D-Darstellungen aus tools/lampen-bilder.mjs)
  sw.js                    Service Worker (VERSION bei Änderungen erhöhen)
  admin.html, js/admin/    Admin-Oberfläche
  content.json             Texte, Farben, Preise (Marketing)
  img/brand/               Logos, Favicon, Mail-Logo, Social-Vorschau
  vendor/, fonts/          Three.js r160 + Schriften, lokal
data/                      Einstellungen, Admin-Benutzer und -Sitzungen, Preis-Historie, Konten, Widerrufe, Anfragen, Mail-Protokoll (nicht im Git)
orders/                    Eingegangene Bestellungen mit Rechnungen (nicht im Git)
tools/
  check-stl.mjs            STL-Validator (watertight, Volumen, BBox …)
  check-printability.mjs   Überhangwinkel einer STL (Druckbarkeit ohne Stützen)
  check-studio-designs.mjs Alle Entwürfe der Formenwelt: STL erzeugen, validieren, Überhänge prüfen
  check-skeleton.mjs, check-voronoi-topology.mjs, check-coral.mjs   Voronoi bzw. Fjordwelle über Formen, Verläufe und Eierbecher
  wartung.mjs              Wartungsmodus bei gestopptem Server schalten (an <kennwort> | an | aus)
  pdf-fonts-bauen.py       Baut die Schnitte in lib/pdf-fonts/ neu (nur bei neuem Zeichenvorrat, braucht fontTools)
  fixtures/                Beleg- und Textvorlagen für die PDF-Prüfskripte
  test-kasse.mjs           Kasse, Belege, Steuerstatus, Storno/Reklamation, Einstellungs-Prüfung, gemeinsamer Preisstand (Golden-Test Bezugspreis und /api/colors, vaseDaten) gegen eine eigene Instanz
  test-kasse-ui.mjs        Kassen-/Konto-Oberfläche serverseitig: Farbschrift, Meldungen je Feld, PLZ, Konto-Adresse, Aktions-Bezugspreis auf Belegen, Danke-Angaben, Widerruf im Konto
  test-admin.mjs           Admin: Reihenfolge, veraltete Tabs (409), Statuswechsel; Kompression, ETag, JSON-LD (eigene Instanz)
  test-finanzen.mjs        Financial Deep Dive: Rabatte/Kosten je Position, USt, Sommerzeit, ISO-Wochen, YTD, Abgleich auf den Cent, Kostensätze, CSV, Rollen (eigene Instanz)
  generate-stl.mjs         STL per CLI erzeugen (Tests/Repro)
  admin-passwort.mjs       Passwort des ersten Inhabers bei gestopptem Server setzen (nur Hash, admins.json + settings.json)
  test-daten.mjs           Prüfung Datenhaltung, Admin-Passwort, Bremsen, Uploads, Aufräumen, Konto (eigene Instanz)
  test-admins.mjs          Admin-Benutzer, Rollen je Route, Sitzungen, Einladungen, Passkeys (nachgebauter Authenticator, eigene Instanz), geschützte Einstellungen samt Formular-Rundlauf aus admin.js
  mail-test.mjs            Mail-Versand und Vorlagen testen
  test-mail.mjs            Wiederholung, Outbox, Vermerke, Vorlagen-Texte — mit eigener Shop-Instanz und Fake-SMTP
  test-referenzpreis.mjs   Unit-Test 30-Tage-Tiefstpreis (§ 11 PAngV) und Größenaufschlag-Grund (groesseGrund) in public/js/pricing.js
  test-recht.mjs           Rechtstexte, Wartungsmodus (auch /llms.txt), öffentliche Adresse, robots/sitemap (mit /vasen und den Produktseiten), Produkthinweise (startet eigene Instanz)
  test-betrieb.mjs         Sicherungs- und Update-Skripte unter deploy/
  test-eingaben.mjs        Eingaben, Fehlerantworten, Schutz-Kopfzeilen, 404, Dateirechte (startet eine eigene Instanz)
  test-paypal.mjs          PayPal-Einzug gegen eine PayPal-Attrappe (ohne Netz, eigene Instanz; Betrag beim Anlegen auch mit Set-Rabatt; Einzug COMPLETED/DECLINED/FAILED/PENDING, INSTRUMENT_DECLINED, kurze Antwort ohne Einzug → Nachfrage; 500 nach dem Einzug → Nachfrage; unklar → `code: 'unklar'`, Admin-Hinweis, derselbe Einzug noch einmal → bezahlt; nach einem unklaren Einzug nie „nichts abgebucht“: nach 3 Stunden, bei 422/401 auf den nächsten Versuch, nach einem Neustart; Neustart mitten im Einzug (Lauf K, mit und ohne Rückkehr der Kundin) und Aufräumen mitten im Einzug (Lauf T); unbekannte ID eingezogen/nicht eingezogen/Nachfrage gescheitert samt Bremse und ohne Überbuchung; Nachfrage im 10-Minuten-Aufräumen mit und ohne Einzug (U9/U10); Admin „Bei PayPal prüfen“ und „freigeben“ (auch freigeben erst nach 10 Minuten), zu früh geprüft, während PayPal noch bucht (RACE2: „frueh“, „Zahlung prüfen“ bleibt „unklar“, danach eingezogen sofort bzw. über das Aufräumen); Kasse in der VM: offener Einzug übersteht ein Neuladen, 404 nur mit Meldung des Servers, mit dem echten submitOrder: danach dazugelegte Vase bleibt im Warenkorb, Hinweis im Danke; 422 PREVIOUS_REQUEST_IN_PROGRESS beim ersten Einzug → „unklar“; Checkout mit erfundenen IDs gebremst)
  test-anfrage.mjs         Lieferzeit je Farbe, Farben „auf Anfrage“, Anfrageformular, Anfrageliste, Rechtstexte (eigene Instanz + Fake-SMTP)
  test-empfehlung.mjs      Empfehlungsprogramm (Provision, Status, Auszahlung, Rechtstexte) und abschaltbarer Druckdatei-Download (eigene Instanz + Fake-SMTP)
  test-galerie.mjs         Entwürfe-Galerie: Startbestand, Einreichen, eigene Bilder, ein Design nur einmal, Moderation, Mails, Herzen, Teilen-Seite, line.galerie, „bestellt“ (eigene Instanz + Fake-SMTP)
  test-mitmachen.mjs       Zusammenspiel Galerie + Empfehlungsprogramm + Admin-Rollen: Teilen-Link mit Code, Ersteller-Seiten, Provision X/Y, Rollen, Sitemap, Service Worker (eigene Instanz + Fake-SMTP)
  test-partner.mjs         Partner-Links und -Codes: Migration, Freischalten, Codes eindeutig, Kasse (Rabatt, Rabatt 0, Aktion, eigener Code), Abschluss, Bremse, Konto, Mail (eigene Instanz + Fake-SMTP)
  test-empfehlung-ui.mjs   Oberfläche dazu: Startseite, empfehlung.js (Logik mit Attrappen: Nachprüfung beim Öffnen, Aktion, ohne Anzeigename, Konto-Kasten), Gutscheinfeld von cart.js (VM: überschreiben, entfernen, wieder einsetzen), Admin (VM), Felder der Server-Antworten und Mails (eigene Instanz + Fake-SMTP)
  test-pdf.mjs, test-html-pdf.mjs, test-legal-pdf.mjs   PDF-Kern, PDF-Satz, Druckfassung der Rechtstexte
  test-pdf-einbau.mjs      PDF-Belege/-Rechtstexte im Shop: Mail-Anhänge, Route, Erneut, Rückfälle (eigene Instanz + Fake-SMTP)
  test-konfigurator.mjs    Maßangabe Ø, Entwürfe in Reglerbereichen, Service Worker (nachgebaut), Startseite/CSS/Bedienhilfen (ohne Browser)
  test-startseite.mjs      Startseite: Regeln, Gerüst, Auslieferung (ohne Kommentare, Kerninfos, JSON-LD OnlineStore, /llms.txt), Vorlauf der Preise, Wir-Form, /api/startseite (eigene Instanz)
  test-startseite-bilder.mjs        Desktop-Startseite: Renders (Maße, Alpha, Konfigurationen gültig), Szenen, Hero/Kacheln/Banner/Story
  test-startseite-konfigurator.mjs  Desktop-Startseite: Konfigurator-Markup, Stil nur body.ss, Form-Kacheln, Lieferzeit, Haken in app.js, Zurücksetzen/Gravur-Banner am Handy
  test-groessenvergleich.mjs        Größenvergleich: Silhouette aus echten Modellen, Skizze (Beschriftung, Fuß auf der Hand, Maßstab, Rahmen, Schrift, Kontrast), Einbau und Aufnahmen am Quelltext
  test-startseite-designs.mjs       Desktop-Startseite: /uhren (noindex), /faq, Galerie-Label, Sets, Anfrage „uhren“, Karussell (kartenAuswahl, 30-Tage-Zeile)/Suche, Sprung /#sets, eingeklappte Entwürfe, Teilen-Symbol (eigene Instanz)
  lampen-stl.mjs                    Lampenschirm als STL in Druckqualität samt Druckprüfung (Kurzform, Ideen-Kennung oder „alle“)
  lampen-bilder.mjs                 Bilder der Lampenschirme aus der 3D-Bühne rendern (Ideen, Titelbild, Teaser; nur über tmp-tests/review/chrome-run.sh)
  lampen-schichten.mjs              Schichtprüfung einer Lampenschirm-STL wie im Slicer (Auflage, Wand, Stege, Fassung) — unabhängig vom Geometrie-Modul
  test-lampen-geometrie.mjs         Lampenschirme: Katalog, Profile, Netze aller Formen × Oberflächen mit eigener Messung, Druckprüfung, STL (ohne Server, mehrere Minuten)
  test-lampen-produkt.mjs           Lampenschirme: Preis, Gewicht, Grenzen der Preiswerte, Kataloge gegen die Geometrie, Prüfung der Position (ohne Server)
  test-lampen-farben.mjs            Lampenschirme: Farben der Ideen gegen die Prod-Palette, Regel für fehlende Farben in js/seite.js (ohne Server)
  test-lampen.mjs                   /lampen: Gerüst, Texte und Kennwerte, Formular, Adressen, Bilder, Einbau in Startseite/Fuß/Suche, Wartung (eigene Instanz + Fake-SMTP)
  test-produktseiten.mjs            Produktseiten /vasen, /vasen/<slug>, /sets/<slug>: Status, Preis = Kasse, 30-Tage-Satz, JSON-LD, Maße, XSS, Sitemap, /llms.txt, Wartung (eigene Instanz)
  test-sicherheit.mjs      Bremsen gegen Code-Raten und Platzhalten: Gutscheine auch ohne Empfehlungsprogramm (Quote und Checkout, gebremst → kein Code mehr), Design-/Listen-Codes (Fehlgriffe, L + 9 Zeichen), Höchstzahl-Gutscheine (3 E-Mail-Adressen je Anschluss, 30-Minuten-Reservierung; per PayPal mit Attrappe und vorgestellter Uhr: wiederholte Klicks + Vorkasse + Mitbewohner, zwei Tabs nacheinander und gleichzeitig eingezogen, letzter Platz gleichzeitig angelegt und gleichzeitig eingezogen, Gerätewechsel mit Gutschein und Guthaben, erneuter Klick spät im Fenster, Guthaben doppelt, gescheiterte Anlage, Einzug einer zweiten Zahlung während des Checkouts der ersten mit Gutschein und Guthaben, liegen gebliebene Zahlung neben einer bezahlten hält keinen zweiten Platz bzw. kein Guthaben) (eigene Instanz)
  test-sets.mjs            Set-Preise: Preisregel, Set-Rabatt (vollständig/unverändert, zwei Stück, Festpreis samt 50-%-Bremse, Rundung in ganzen Cent, überlappende Sets), mit Gutschein (Mindestwert vor Set-Rabatt)/Aktion/Versand, alter Kassen-Tab, Liste aus dem Warenkorb, Browser = Server (cart.js in einer VM), Bestellung, Rechnung/PDF, Mail, CSV, Provision, Admin-Vorschau (eigene Instanz)
  test-startseite-vertrauen.mjs     Desktop-Startseite: Kundenstimmen, Siegel/Presse, Zuhause, Aktion/Code, Logo-Upload, Datenschutz (eigene Instanz)
deploy/                    Produktivserver: systemd, nginx (+ Logformat), Sicherung, Update, journald/logrotate, Mailserver
docs/marke.md              Markenleitfaden
docs/rechtstexte.md        Notiz zu den Rechtstexten (Annahmen, offene Punkte, PDF-Anhänge)
docs/studio-redesign.md, docs/generated-scenes.md   Gestaltung der Startseite, Bildherkunft und Prompts
docs/LICENSES.md           Lizenzen der Schriften und Szenen
docs/marketing.md          Marketing-Plan (Stand der Eierbecher-Zeit, damals OVJU)
```

## Test- und Produktivserver

- **Testserver** (dieser Ordner, `node server.js` auf Port 4488): Hier wird jede Änderung zuerst gemacht und geprüft.
- **Produktivserver** (www.formsam.com, 178.254.22.240): `/srv/formsam`, systemd-Dienst `formsam` (Node intern auf
  127.0.0.1:4488), davor nginx mit Let's-Encrypt-Zertifikat (`deploy/nginx-formsam.conf`, `deploy/formsam.service`).
  Übernahme erst nach Prüfung bzw. Freigabe: Code nach GitHub pushen, dann auf dem Produktivserver
  `bash /srv/formsam/deploy/prod-update.sh`. Daten (`data/`, `orders/`, Galerie) liegen nur auf dem jeweiligen Server;
  tägliche Sicherung nach `/var/backups/formsam` (14 Tage).

### Update und Zurück (`deploy/prod-update.sh`)

1. Prüft, ob `settings.json`, `users.json`, `designs.json`, `lists.json`, `paypal-captures.json`, `admins.json` und `auszahlungen.json`
   lesbares JSON sind (die Dateien, bei denen der Shop sonst den Start abbricht; fehlende zählen nicht), und sichert mit
   `formsam-backup` — schlägt eins fehl, bricht das Update ab, ohne etwas zu ändern.
2. Holt `origin/main`, merkt sich den alten Stand in `/var/backups/formsam/letztes-update`, prüft alle Server-Module mit
   `node --check` (`server.js`, `lib/*.js`, `public/js/pricing.js` — die gemeinsame Preislogik — sowie `public/js/galerie-regel.js` und
   `public/js/studio-designs.js`, die der Server für die Galerie mitlädt, `public/js/druck-schaetzung.js` für die Finanzen und `public/js/lampen-produkt.js`,
   `public/js/lampen-ab.js`, `public/lampen/js/lampen-geometrie.js` für die Lampenschirme; Syntaxfehler → sofort zurück, der Dienst lief weiter) und
   startet neu.
3. Wartet bis zu 60 s, bis `/api/pricing` antwortet (200, im Wartungsmodus 503 mit `X-Formsam-Wartung`). Antwortet der
   Shop nicht, geht das Skript automatisch auf den alten Stand zurück und zeigt das Journal.
4. Spielt ein geändertes `deploy/formsam-backup` (bzw. `stalwart-backup`) nach `/usr/local/sbin` ein und meldet fehlende
   Protokoll-Einstellungen (siehe unten) sowie in `/etc/nginx/sites-available/formsam` eine Uploadgrenze unter 200 MB
   (`client_max_body_size`; sonst scheitern Bestellungen mit großen Druckdateien an einer 413-Seite von nginx, die Kasse meldet nur
   „der Shop antwortet gerade nicht“) oder eine fehlende HSTS-Zeile — dann die Zeile aus `deploy/nginx-formsam.conf` übernehmen und
   `nginx -t && systemctl reload nginx`. Nur Hinweise, das Update läuft trotzdem durch.

Zurück auf den Stand vor dem letzten Update (nur Code, Daten bleiben): `bash /srv/formsam/deploy/prod-update.sh --zurueck`
(oder `--zurueck <commit>` für einen bestimmten Stand). Auch das prüft vorher die Datendateien.
- **Erstes Update mit dem alten Skript:** Das alte `prod-update.sh` merkt sich keinen Stand (`letztes-update` fehlt). Das anschließende
  `--pruefen` trägt ihn aus `git reflog` nach; `--zurueck` ohne gemerkten Stand ändert nichts und nennt den Stand laut reflog samt
  Befehl. git als root in `/srv/formsam` scheitert an „dubious ownership“ — von Hand immer `sudo -u formsam git -C /srv/formsam …`.
- **Startet die neue Fassung mit „… ist beschädigt – Start abgebrochen“ nicht, nicht zurückgehen:** Eine ältere Fassung liefe mit
  Standardwerten los (bekanntes Admin-Passwort, Rechnungsnummer 1) und überschriebe `settings.json`. Erst die Datei reparieren oder
  aus der Sicherung holen (unten), dann neu starten. Das Skript lehnt Update und Rückweg mit beschädigter Datei ab.
- Geht es auf eine Fassung von vor dem Admin-Hash zurück, bleibt der Admin dort gesperrt (Platzhalter statt `formsam-admin`, siehe
  [Admin-Passwort](#admin-passwort)). Mails, die in diesem Moment noch auf einen weiteren Versuch warten, schickt eine Fassung von vor
  der Outbox-Version 2 nicht mehr (sie markiert sie als Fehler) — vorher im Admin unter ✉️ nachsehen, dass keine Mail mehr wartet.
- Eine Fassung von vor den Rechtsangaben je Server kennt AV-Vertrag, Mail-Versand und Mail-Anbieter nicht und schreibt sie aus
  `settings.legal` heraus. Diese Fassung hält sie zusätzlich in `settings.rechtsangaben` und holt sie nach dem erneuten Update von dort
  zurück (AV-Vertrag nur, wenn der Hoster derselbe geblieben ist). Nach dem erneuten Update trotzdem Admin → Mein Unternehmen →
  Rechtstexte und `/datenschutz` kurz ansehen.
- Eine Fassung von vor den Gutschein-Grenzen kennt „gültig bis“ und „höchstens n Einlösungen“ nicht: Dort gilt ein abgelaufener
  oder schon vergebener Code wieder unbegrenzt. Solche Codes für die Dauer des Rückwegs im Admin unter Gutscheine auf inaktiv
  setzen. Die Felder bleiben in `settings.json` stehen (auch wenn der alte Admin speichert) und gelten nach dem erneuten Update wieder.
- Eine Fassung von vor dem Empfehlungsprogramm ignoriert `settings.empfehlung`, `user.empfehlung`, `data/auszahlungen.json` und
  `order.empfehlung`/`order.provisionen` (alles bleibt stehen und gilt nach dem erneuten Update wieder); in dieser Zeit entstehen keine
  Zuordnungen und Provisionen. Den Schalter `shop.stlDownload` schreibt sie beim Start heraus — nach dem erneuten Update ist der
  Druckdatei-Download wieder **an**; bei Bedarf im Admin unter System wieder ausschalten.
- Eine Fassung von vor den Partner-Links (vor dem 01.12.2026) kennt Freischaltung, Rabatt für Bestellende, Zustimmung und „Link für alle“
  nicht: Sie gibt **jeder** aktiven Teilnahme wieder einen Link (ohne Rabatt), Partner-Codes im Gutscheinfeld gelten dort als unbekannt, und
  eigene Codes, die sie nicht kennt (nicht 6–8 Zeichen aus dem Zufalls-Alphabet, etwa „MIA10“), gelten dort weder als Link noch für die
  Galerie-Provision dieser Person (kein Absturz). Speichert der alte Admin die Programm-Einstellungen, fällt `linkFuerAlle` weg (wieder aus).
  `partner`, `zustimmungAt`, `alteCodes`, `order.coupon.empfehlung` und `data/empfehlung-codes-alt.json` bleiben stehen; Rechnungen mit
  Partner-Rabatt sind schon geschrieben. Nach dem erneuten Update gilt alles wieder (die Migration ändert nichts mehr).
- Eine Fassung von vor der Galerie und den Admin-Benutzern ignoriert `data/galerie.json`, `galerie-likes.json`, `galerie-bilder/`,
  `admins.json` und `admin-sitzungen.json` (alles bleibt stehen). Löscht in dieser Zeit jemand sein Konto, bleiben seine Galerie-Einträge
  zunächst stehen; der erste Start nach dem erneuten Update entfernt sie samt Herzen (Protokollzeile „🖼️ Galerie: … gelöschter Konten
  entfernt“). Die Admin-Anmeldung der alten Fassung nutzt das Passwort des Haupt-Inhabers (`settings.adminKeyHash`).
- Eine Fassung von vor den Set-Preisen kennt `sets[].preis` nicht: Sets kosten dort die Summe der Entwürfe (kein Set-Rabatt in Warenkorb
  und Kasse). Sie schreibt die Startseiten-Einstellungen beim Start neu, die Preisregeln fallen dabei aus `settings.json` heraus — nach
  dem erneuten Update unter Admin → 🏠 Startseite → Sets wieder eintragen. Sie kennt auch `zuhause.zeigen` nicht: „Zuhause bei formsam“
  erscheint dort wieder, sobald Galerie-Fotos da sind, und das Feld fällt beim Start weg — nach dem erneuten Update ist der Abschnitt aus,
  bis er unter Admin → 🏠 Startseite wieder eingeschaltet wird. Gutscheine mit Mindestbestellwert misst sie am Warenwert ohne Set-Abzug
  (wie jetzt). Bestellungen mit Set-Rabatt behalten `sets`, `setRabatt` und
  `lines[].setOff`, ihre Rechnungen und festgehaltenen Provisionen; nur eine Teilerstattung rechnet die alte Fassung ohne Set-Anteil
  (Bezug der Provision etwas höher).
- Eine Fassung von vor dem Financial Deep Dive ignoriert `settings.finanzen` und `order.finanzenAus` (beides bleibt stehen und gilt nach dem
  erneuten Update wieder); ihr Admin zeigt den Bereich nicht, die Druckwarteschlange rechnet mit ihrer eigenen (gleichen) Formel.
Nur prüfen: `bash /srv/formsam/deploy/prod-update.sh --pruefen`. Test der Skripte (Attrappe, ohne Server): `node tools/test-betrieb.mjs`.

### Sicherung

`formsam-backup` (cron 3:15 Uhr und vor jedem Update) packt `data/`, `orders/` und die Galerie nach
`/var/backups/formsam/formsam-<Datum>.tar.gz`, prüft das Archiv und löscht Sicherungen nach 14 Tagen. Fehler stehen auf
stderr und im Journal (`journalctl -t formsam-backup`), Exit-Code 1 = keine brauchbare Sicherung; ändert sich während des
Packens eine Datei, gibt es nur eine Warnung. **Empfehlung: zusätzlich eine Sicherung außer Haus** — die 14 Tage auf
derselben Platte helfen nicht, wenn der Server ausfällt, und Rechnungen müssen acht Jahre aufbewahrt werden. Am
einfachsten verschlüsselt (z. B. restic oder borg) auf Speicher bei einem anderen Anbieter oder regelmäßig auf einen
eigenen Rechner. Ein fremder Speicher ist ein weiterer Auftragsverarbeiter: AV-Vertrag schließen und die
Datenschutzerklärung ergänzen (docs/rechtstexte.md, Punkt 7).

### Wiederherstellung aus der Sicherung

1. `systemctl stop formsam`
2. Sicherung aussuchen: `ls -lt /var/backups/formsam/ | head` (Inhalt ansehen: `tar -tzf <Datei> | less`)
3. Den kaputten Stand beiseitelegen (nicht löschen): `cd /srv/formsam && S=$(date +%F-%H%M) && mv data data.alt-$S && mv orders orders.alt-$S`
   (Galerie nur, wenn sie betroffen ist: `mv public/img/gallery public/img/gallery.alt-$S`)
4. Auspacken: `tar -C /srv/formsam -xzf /var/backups/formsam/formsam-<Datum>.tar.gz data orders` (+ `public/img/gallery`)
5. Rechte: `chown -R formsam:formsam data orders public/img/gallery`
6. `systemctl start formsam`, prüfen: `curl -sI http://127.0.0.1:4488/api/pricing` und Admin → Übersicht
7. Was nach der Sicherung dazukam (Bestellungen, Widerrufe, Konten), steht noch in `data.alt-…`/`orders.alt-…` bzw. in den
   Admin-Kopien im Postfach — einzelne Bestellordner lassen sich bei angehaltenem Dienst einfach zurückkopieren. Danach die
   `*.alt-*`-Ordner löschen (sie enthalten Kundendaten).

Nur eine einzelne Bestellung zurückholen: `tar -C /root/wiederherstellung -xzf <Datei> orders/<Bestellnummer>`, Dienst
anhalten, Ordner nach `/srv/formsam/orders/` kopieren, `chown -R formsam:formsam`, starten.
Mailserver: siehe Abschnitt Mailserver („Sicherung“).

### Protokolle und Sicherungen (14 Tage, wie in der Datenschutzerklärung)

Einmal einspielen (root), danach zeigt `prod-update.sh --pruefen` nichts mehr an:

```bash
# Systemprotokoll (Shop und Stalwart schreiben ins Journal): 14 Tage, Dateien täglich wechseln
install -D -m 644 /srv/formsam/deploy/journald-formsam.conf /etc/systemd/journald.conf.d/formsam.conf
systemctl restart systemd-journald && journalctl --vacuum-time=14d
# nginx: Zugriffsprotokoll ohne Query-String (Beleg-Schlüssel ?k=…, ?reset=…), eigener Ordner, 14 Tage
install -d -m 755 /var/log/nginx/formsam
install -m 644 /srv/formsam/deploy/nginx-formsam-log.conf /etc/nginx/conf.d/formsam-log.conf
install -m 644 /srv/formsam/deploy/logrotate-formsam-nginx /etc/logrotate.d/formsam-nginx
# in /etc/nginx/sites-available/formsam (auch im von certbot ergänzten 443-Block) und formsam-mail je server-Block:
#   access_log /var/log/nginx/formsam/access.log formsam;        bzw. …/mail-access.log formsam;
nginx -t && systemctl reload nginx
```

Die übrigen nginx-Protokolle (`/var/log/nginx/access.log`, `error.log`) rotiert das Paket selbst
(`/etc/logrotate.d/nginx`, Debian/Ubuntu: `daily`, `rotate 14`) — einmal nachsehen. Das Fehlerprotokoll kann bei
Störungen eine Anfragezeile samt Schlüssel enthalten; es ist nur für root/adm lesbar und nach 14 Tagen weg.

## Mailserver (nur Produktivserver)

Stalwart 1.1 (Rust; SMTP, IMAP, JMAP, Spamfilter, Admin-Oberfläche) läuft auf dem Produktivserver als Dienst
`stalwart` (Benutzer `stalwart`, Binärdatei `/usr/local/bin/stalwart`, Daten RocksDB in `/var/lib/stalwart`,
Umgebung `/etc/stalwart/stalwart.env`). Mail-Host ist **mx.formsam.com**.

- **Ports:** 25 (Empfang, STARTTLS), 465 (Versand, TLS), 587 (Versand, STARTTLS), 993 (IMAP, TLS) bedient Stalwart
  direkt. Die Web-Dienste (Admin `/admin`, Konto `/account`, JMAP, Autokonfiguration, MTA-STS) laufen nur intern auf
  127.0.0.1:8080; nginx macht davor HTTPS (`deploy/nginx-formsam-mail.conf`) und gibt die Besucher-IP per
  X-Forwarded-For weiter (Sperren/Rate-Limits). POP3, ManageSieve und Port 443 von Stalwart sind bewusst aus.
- **Webmail:** https://webmail.formsam.com → https://mx.formsam.com/webmail/ — Bulwark Lite 1.21.2, von Stalwart selbst
  ausgeliefert (Application-Objekt, Paket als `file://` in `/var/lib/stalwart/bundles`, Prüfsumme geprüft; in
  `config.json` des Pakets `noThirdPartyTraffic: true` → keine Telemetrie/externen Icons). Anmeldung über den
  registrierten OAuth-Client `bulwark-webmail` (Scopes mail/contacts/calendars/files/security/settings, kein `full`).
  Die Application hat `oauthClientId: bulwark-webmail` → Knopf „Mit SSO anmelden“ führt auf Stalwarts eigene
  Anmeldeseite, dort geht auch **Passkey** (für Konten ohne Passwort nötig; Passwort-Formular bleibt daneben).
  Update: neues Paket laden, `sha256sum -c`, config.json wie oben anpassen, `resourceUrl` umstellen,
  `stalwart-cli create Action/UpdateApps`.
- **Konfiguration:** `deploy/stalwart-plan.ndjson` (Domain, Zertifikat, Listener, Log ins Journal, Konten, OAuth-Client,
  Apps, HTTP, Systemeinstellungen; Passwörter als Platzhalter). Eingespielt mit `stalwart-cli apply` im
  Recovery-Modus (dann Port 8080 per iptables von außen sperren und nginx-Site `formsam-mail` vorübergehend
  abschalten — der Recovery-Listener hat keinen Brute-Force-Schutz). CLI auf dem Server: `. /root/.stalwart-cli.env`.
- **Konten:** admin@ (Verwaltung), shop@ (Versand der Shop-Mails), julian@ und chris@ (persönlich, im Plan nicht
  enthalten). Erstzugänge in `/root/formsam-mail-zugaenge.txt` (nur root). Ein Konto darf nur mit eigener Adresse senden
  — oder mit der Adresse einer Gruppe, in der es Mitglied ist (`mustMatchSender`).
- **hallo@ ist seit 03.12.2026 ein Gruppenpostfach** (Account `@type: Group`, Aliase postmaster@, abuse@; ohne eigenes
  Passwort). Mitglieder: julian@ und chris@ (`memberGroupIds` am Benutzer, nicht im Plan:
  `stalwart-cli update Account <id> --json '{"memberGroupIds/<gruppen-id>":true}'`, entfernen mit `null`). Mitglieder sehen
  alle Ordner der Gruppe mit allen Rechten — im Webmail als eigenes Postfach, per IMAP unter
  `Shared Folders/hallo@formsam.com/…` — und können als hallo@ senden (Absendername der Gruppen-Identitäten: „formsam“).
  Gesendete Mails landen je nach Programm im eigenen „Gesendet“ (iPhone über SMTP) oder im „Gesendet“ der Gruppe (Webmail).
  Das frühere Benutzerkonto hallo@ wurde nach dem Kopieren gelöscht (03.12.2026). Ein Benutzer
  lässt sich in Stalwart nicht in eine Gruppe umwandeln — Umbau: Gruppe anlegen, Mitglieder eintragen, Mails per IMAP
  `UID COPY` kopieren (behält Gelesen-Status und Datum), dann in einem JMAP-Aufruf `x:Account/set` Benutzer umbenennen
  (Aliase leeren) und Gruppe auf den Namen samt Aliasen setzen.
- **Zertifikat:** certbot `mx.formsam.com` (+ webmail, autodiscover, autoconfig, mta-sts); `deploy/stalwart-zertifikat.sh` als
  Deploy-Hook kopiert es nach `/etc/stalwart/tls` und startet Stalwart neu.
- **DKIM:** RSA + Ed25519 (Selektoren `v1-rsa-20261120`, `v1-ed25519-20261120`); bei manueller DNS-Pflege rotiert
  Stalwart die Schlüssel nicht, die DNS-Einträge bleiben also gültig. DMARC-/TLS-Berichte an postmaster@ wertet
  Stalwart selbst aus (nicht ins Postfach, `inboundReportForwarding: false`).
- **DNS prüfen:** `bash deploy/mail-dns-pruefen.sh` (MX, SPF, DKIM, DMARC, PTR, Autokonfiguration).
- **Sicherung:** `deploy/stalwart-backup` täglich 3:40 Uhr nach `/var/backups/stalwart` (14 Tage); hält den Dienst
  dafür ein paar Sekunden an (RocksDB lässt sich nur angehalten konsistent kopieren). Fehler: stderr, Journal
  (`journalctl -t stalwart-backup`), Exit-Code ≠ 0. Wiederherstellen: `systemctl stop stalwart; tar -C / -xzf <Sicherung>;
  systemctl start stalwart`.
- **Admin-Oberfläche öffentlich** (`https://mx.formsam.com/admin`): bewusst, damit die Anmeldung per Passkey auch unterwegs
  geht. Empfehlung: Admin-Konto nur mit Passkey bzw. langem Passwort + zweitem Faktor, Stalwarts eigene Sperren
  (Fehlversuche je IP) eingeschaltet lassen, Stalwart aktuell halten. Wer nur von festen Adressen verwaltet, kann `/admin`
  in `nginx-formsam-mail.conf` per `allow`/`deny` oder Basic-Auth davor beschränken (sperrt aber mobile Zugriffe aus).
  Die Web-Oberfläche (webui.zip) beim Update wie Bulwark mit Prüfsumme laden.
- **Shop:** SMTP mx.formsam.com:465, Benutzer shop@formsam.com, Antwort und Admin-Kopie an hallo@formsam.com — seit
  20.11.2026 eingeschaltet (DNS und Reverse-DNS bei 1blu gesetzt, Gmail nimmt an).
- **Rückläufer (Bounces):** Envelope-Absender der Shop-Mails ist shop@formsam.com (ein Konto darf nur mit eigener Adresse
  senden — bleibt so). Unzustellbarkeitsmeldungen, z. B. bei einem Tippfehler in der Kundenadresse, landen deshalb im
  Postfach **shop@** und nicht im Shop: Das Versandprotokoll zeigt „gesendet“, sobald Stalwart die Mail angenommen hat.
  shop@ im Webmail regelmäßig ansehen (oder in Stalwart eine Weiterleitung an hallo@ einrichten). Antworten der Kundschaft
  gehen über Reply-To an hallo@.

## Wartungsmodus

Vor dem ganzen Shop steht dann eine Wartungsseite mit Zugangskennwort (unten Links zu Impressum, Datenschutz und
„Vertrag widerrufen“); wer es eingibt, sieht den Shop 30 Tage lang normal (Cookie `fs_zugang` = Ablaufdatum + HMAC über
Kennwort-Hash und Ablauf; ein neues Kennwort sperrt alle Freigaben, Cookies aus der Zeit vor diesem Format gelten nicht
mehr — einmal neu eingeben). **Ohne Kennwort erreichbar** bleiben: die Rechtsseiten, die Widerrufsfunktion
(`POST /api/widerruf`), Belege aus Mails und Konto (`/orders/<ID>/rechnung|gutschrift|storno.html|.pdf`, Schlüssel wird wie
immer geprüft), `/robots.txt` (dann `Disallow: /` mit `Cache-Control: max-age=300`, damit Suchmaschinen die Sperre nach
der Wartung nicht noch einen Tag lang behalten), Favicon, Logos, Schriften, Manifest und `sw.js`. Alles andere: Seiten →
Wartungsseite (503, `Retry-After: 3600`), API → 503 bewusst ohne `Retry-After` (sonst warten `curl --retry` und Überwachungen
eine Stunde, auch wenn die Wartung längst vorbei ist; JSON mit `code: 'wartung'`). Das Freigabe-Cookie bekommt beim Einschalten nur
der Browser, der schaltet (das Cookie gilt für alle seine Tabs) — ein schon offener Admin auf einem anderen Gerät oder in einem anderen Browser speichert danach nichts mehr und meldet „Wartungsmodus ist an –
dieser Browser ist dafür noch nicht freigeschaltet … Seite neu laden und das Zugangskennwort eingeben“. Pfade mit kodiertem Schrägstrich/Backslash oder `..` beantwortet das
Tor mit 400; das Ziel nach dem Kennwort ist immer ein Pfad dieser Seite (keine Steuer-/Leerzeichen, gleicher Host, auch
nach dem Auflösen von Punktsegmenten kein `//host`).
Schalten im Admin unter System oder auf dem Server (Shop-Server vorher stoppen, danach starten):

```
node tools/wartung.mjs an <kennwort>   # einschalten (neues Kennwort sperrt alle bisherigen Freigaben)
node tools/wartung.mjs aus             # Shop für alle sichtbar
node tools/wartung.mjs status
```

Gespeichert wird nur ein scrypt-Hash (settings.wartung). Nach 10 Fehlversuchen je IP (30 je IPv6-/48) in 15 Minuten prüft das Tor für diese
IP ein Kennwort nur noch nach einer Pause, die mit jeder Prüfung wächst (30 s, 60 s, 120 s … höchstens 5 Minuten; 429 mit
`Retry-After`; vergessen nach einer Stunde Ruhe oder beim richtigen Kennwort) — Raten bleibt etwa so langsam wie mit fester
Sperre, das richtige Kennwort kommt nach kurzer Wartezeit trotzdem durch. Liegen insgesamt 300 Fehlversuche im Fenster (Raten aus
vielen Netzen), hat jede IP vor der Pause nur noch einen Versuch. Die Prüfung (scrypt) läuft asynchron in derselben Warteschlange wie
die Admin- und Kundenanmeldung (`pruefPlatz`, `scryptAsync`) — viele Versuche legen so weder Rechtsseiten noch Widerruf lahm; ist die
Warteschlange voll, kommt 503 „Gerade ist sehr viel los“ (zählt nicht als Fehlversuch). Hinter nginx (`TRUST_PROXY=1`) bekommt das Cookie `Secure`, wenn `X-Forwarded-Proto` https ist
(Groß-/Kleinschreibung egal).

## Flüssige Bedienung auf dem Handy

Eine Gravur-Vorschau kostet auf Handys 0,5–2 s Rechenzeit. Deshalb rechnet der Konfigurator in einem Web Worker
(`public/js/model-worker.js`): Die Seite bleibt beim Tippen, Ziehen und Formwechsel bedienbar, es zählt immer nur der
neueste Stand, und ab 160 ms Rechenzeit zeigt die Bühne einen Fortschrittsbalken mit „Gravur/Form/Oberfläche wird
berechnet …“. Warenkorb, Download, Design-Code und Listen warten automatisch auf den fertigen Stand. Druckdateien für
Download und Kasse entstehen ebenfalls im Worker. Ohne Worker-Unterstützung rechnet die Seite wie früher selbst.
Die Startseite hat neben dem Konfigurator keine zweite WebGL-Szene und keine Hintergrundarbeit mehr (die 3D-Formenwelt und die
Muster-Vorschaubilder der alten Handy-Seite laden nicht mehr), es gibt also nichts mehr zu pausieren; Seitenschriften am Handy nur Jost und
Inter (Fraunces nicht mehr – seit 05.12.2026 auch am Desktop nicht mehr). Bedienung und Messwerte des Konfigurators am Handy (Bildrate der Bühne, Rechenzeiten, Andocken, „Weiter“):
„Startseite am Handy: Konfigurator und Dialoge“, „… Zusammenführung und Abnahme“ und „… Nachbesserung“ (die randlose Bühne lässt an
beiden Rändern je 24 px zum Scrollen der Seite, hinter offenen Blättern steht die Seite still, beim Laden rutscht nichts). Die Gravurschriften lädt der Worker erst
auf Zuruf (`model-builder.js` `preloadFonts`: Gravur-Reiter, „Weiter: Gravur“, Häkchen, Feld, Schriftwahl) oder mit dem ersten Text.
Wichtig: Module, die der Worker lädt, importieren three.js relativ (`../vendor/three.module.js`), nicht über die Import-Map.

## Qualitätssicherung

```bash
npm run setup   # einmalig: three-Symlink für die CLI-Tools
npm run check   # erzeugt eine Referenz-Vase als STL und validiert sie
node tools/check-stl.mjs orders/<ID>/<datei>.stl   # Bestellung prüfen
node tools/check-printability.mjs <datei.stl>      # Überhänge einer STL
node tools/check-studio-designs.mjs && node tools/check-skeleton.mjs && node tools/check-voronoi-topology.mjs && node tools/check-coral.mjs   # Geometrie (nach npm run setup)
node tools/test-kasse.mjs                          # Kasse/Belege/Einstellungen, Preisstand des Servers (startet eine eigene Instanz unter tmp-tests/)
node tools/test-kasse-ui.mjs                       # Kasse/Konto: Farbschrift, Feldmeldungen, PLZ, Aktions-Bezugspreis, Danke-Angaben (eigene Instanz)
node tools/test-admin.mjs                          # Admin (veraltete Tabs, Reihenfolge), Kompression/ETag, JSON-LD (eigene Instanz)
node tools/mail-test.mjs --smoke                   # Mail-Versand und alle Vorlagen
node tools/test-mail.mjs                           # Zustellung/Wiederholung, Protokoll, Vermerke, Vorlagen (eigene Instanz)
node tools/test-referenzpreis.mjs                  # Streichpreis = niedrigster Preis der letzten 30 Tage, Größenaufschlag-Grund
node tools/test-recht.mjs                          # Rechtstexte, Wartungstor, Startseite/robots/sitemap (mit /vasen und den Produktseiten), Produkthinweise (eigene Instanz)
node tools/test-betrieb.mjs                        # deploy/: Sicherung und prod-update.sh in einer Attrappe
node tools/test-eingaben.mjs                       # Eingaben, 400/404/405/413, Kopfzeilen, Dateirechte (eigene Instanz, Port 4545–4549)
node tools/test-daten.mjs                          # Dateien, Admin-Passwort, Bremsen, Uploads, Aufräumen, Konto (eigene Instanz)
node tools/test-admins.mjs                         # Admin-Benutzer, Rollen, Sitzungen, Einladungen, Passkeys mit nachgebautem Authenticator (eigene Instanz + Fake-SMTP)
node tools/test-paypal.mjs                         # PayPal-Einzug gegen eine Attrappe (kein Aufruf bei PayPal, eigene Instanz)
node tools/test-anfrage.mjs                        # Lieferzeit je Farbe, „auf Anfrage“, Anfrageformular und -liste (eigene Instanz + Fake-SMTP)
node tools/test-empfehlung.mjs                     # Empfehlungsprogramm, Auszahlungen, /mitmachen, Druckdatei-Download aus (eigene Instanz + Fake-SMTP)
node tools/test-galerie.mjs                        # Entwürfe zum Nachbestellen: Einreichen, Moderation, Herzen, Teilen, line.galerie (eigene Instanz + Fake-SMTP)
node tools/test-mitmachen.mjs                      # Galerie × Empfehlungsprogramm × Admin-Rollen: Teilen-Link mit Code, Ersteller-Seiten, Provision X/Y, Rollen (eigene Instanz)
node tools/test-partner.mjs                        # Partner-Links/-Codes: Migration, Freischalten, Kasse, Abschluss, Bremse, Konto, Mail (eigene Instanz + Fake-SMTP)
node tools/test-empfehlung-ui.mjs                  # Oberfläche der Partner-Codes: Startseite, Shop-Logik, Kasse, Admin, Server-Felder (eigene Instanz + Fake-SMTP)
node tools/test-pdf.mjs && node tools/test-html-pdf.mjs && node tools/test-legal-pdf.mjs   # PDF-Kern, Satz, Druckfassung
node tools/test-pdf-einbau.mjs                     # PDF-Belege und -Rechtstexte in Mails, Route, Erneut, Rückfälle (eigene Instanz)
node tools/test-konfigurator.mjs                   # Ø-Angabe, Entwürfe, Service Worker, Startseite/Bedienhilfen (ohne Server, ohne Browser)
node tools/test-startseite.mjs                     # Startseite: Regeln, Gerüst, Auslieferung (ohne Kommentare, Kerninfos, JSON-LD OnlineStore, /llms.txt), /api/startseite (eigene Instanz)
node tools/test-startseite-bilder.mjs              # Startseite: Renders und Szenen, Handy-Abschnitte (eigene Instanz, ohne Browser)
node tools/test-startseite-konfigurator.mjs        # Startseite: Konfigurator, am Handy samt Leisten und Dialogen (ohne Server, ohne Browser)
node tools/test-groessenvergleich.mjs              # Größenvergleich: Silhouette, Skizze, Einbau und Aufnahmen am Quelltext (ohne Server, ohne Browser)
node tools/test-startseite-designs.mjs             # Startseite: /uhren (noindex), FAQ, Sets, Label, Karussell (kartenAuswahl: nur bestellbare Farben vorn), 30-Tage-Zeile, Sprung /#sets, Suche (eigene Instanz)
node tools/test-lampen-geometrie.mjs               # Lampenschirme: Geometrie, Druckprüfung, STL (ohne Server, ≈ 5 Minuten)
node tools/test-lampen-geometrie.mjs --alles       # dazu die große Matrix aller Reglerecken und 760 Zufalls-Schirme (≈ 35 Minuten)
node tools/test-lampen.mjs                         # /lampen: Seite, Texte, Formular, Einbau in Startseite/Fuß/Suche (eigene Instanz)
node tools/test-lampen-produkt.mjs                 # Lampenschirme: Preisregel, Gewicht, Kataloge gegen die Geometrie (ohne Server)
node tools/test-lampen-farben.mjs                  # Lampenschirme: Ideen-Farben gegen die Prod-Palette, Regel für fehlende Farben (ohne Server)
node tools/lampen-stl.mjs alle                     # Lampenschirme: STL aller Ideen in Druckqualität nach tmp-tests/lampen/stl/, mit Druckprüfung
node tools/lampen-schichten.mjs tmp-tests/lampen/stl/*.stl   # Schichtprüfung dieser STL-Dateien wie im Slicer (unabhängige Gegenprüfung)
node tools/test-produktseiten.mjs                 # Produktseiten /vasen, /vasen/<slug>, /sets/<slug>: Status, Preis = Kasse, 30-Tage-Satz, JSON-LD, Maße, XSS, Sitemap, /llms.txt, Wartung (eigene Instanz)
node tools/test-sicherheit.mjs                      # Bremsen gegen Code-Raten (Gutscheine, Design-/Listen-Codes) und Höchstzahl-Gutscheine (eigene Instanz)
node tools/test-sets.mjs                           # Set-Preise: Set-Rabatt in Warenkorb, Kasse, Belegen, Provision (eigene Instanz)
node tools/test-startseite-vertrauen.mjs           # Startseite: Bewertungen, Siegel/Presse, Zuhause, Aktion (eigene Instanz)
```

Der Validator prüft: Dateikonsistenz, degenerierte Dreiecke, NaN, Bounding Box,
Watertightness (jede Kante exakt gepaart) und positives Volumen.

## Druckbarkeit der Muster (gemessen mit tools/check-printability.mjs)

Bewertung (UI-Ampel und `tools/check-printability.mjs`): **Silhouette** (Grundform) streng — >50° ⚠️, >62° ❌;
**Muster-Flanken** sind selbsttragende Mikro-Features (Tiefe ≤ 1,6 mm < 2-mm-Faustregel) und höchstens ⚠️.
Querwellen werden zusätzlich serverseitig auf druckbare Wellenlänge/Amplitude geklemmt.

## Druck-Empfehlung (Bambu Studio)

- Material: **PLA matt**, Schichthöhe 0.16–0.20 mm
- Ausgangspunkt: 3 Wandlinien, 10–15 % Infill. Stützenbedarf hängt von der gewählten Form ab; Voronoi-Öffnungen separat prüfen.
- Vasen stehen flach auf dem Bett — einfach STL öffnen, Farbe wählen, slicen
- Vasen außer Voronoi sind geschlossene Hohlkörper (2,2 mm Wand + Musterzugabe + Boden) — normal slicen, kein Vasenmodus nötig
- Voronoi ist offen: Trockenblumen oder passender Einsatz. Brücken und Stützen im Slicer prüfen.
