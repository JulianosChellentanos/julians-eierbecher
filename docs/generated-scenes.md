# formsam – FDM-Bildserie

9 Motive (ursprünglich 15), erstellt mit dem eingebauten **imagegen**-Tool. Als Geometrievorlage dienten Renderings aus dem tatsächlichen Konfigurator. Alle Bilder wurden visuell geprüft, in das Projekt kopiert und für die Website als WebP (Qualität 92 %, unveränderte Abmessungen) gespeichert. Die PNG-Originale bleiben erhalten — nicht im Git, seit 05.12.2026 auf dem Testserver unter `/root/formsam-originale/img-studio/` (außerhalb von `public/`, also nicht mehr öffentlich abrufbar).

Die Bildserie ersetzt die vorherigen Marketingbilder und Formenkarten. Die Bilder sind KI-Inszenierungen; für die genaue Form ist die Live-3D-Vorschau maßgeblich. Sichtbare horizontale Filamentschichten sind Teil jedes Prompts. Matte, glänzende und Silk-Oberflächen werden als gedrucktes PLA dargestellt.

## Dateien

| Motiv | Website | PNG-Original |
|---|---|---|
| fdm-hammer-copper | [WebP](../public/img/studio/fdm-hammer-copper.webp) | `fdm-hammer-copper.png` |
| fdm-voronoi | [WebP](../public/img/studio/fdm-voronoi.webp) | `fdm-voronoi.png` |
| fdm-fjord | [WebP](../public/img/studio/fdm-fjord.webp) | `fdm-fjord.png` |
| fdm-card-twist | [WebP](../public/img/studio/fdm-card-twist.webp) | `fdm-card-twist.png` |
| fdm-card-orbit | [WebP](../public/img/studio/fdm-card-orbit.webp) | `fdm-card-orbit.png` |
| fdm-card-flow | [WebP](../public/img/studio/fdm-card-flow.webp) | `fdm-card-flow.png` |
| fdm-card-drop | [WebP](../public/img/studio/fdm-card-drop.webp) | `fdm-card-drop.png` |
| fdm-card-column | [WebP](../public/img/studio/fdm-card-column.webp) | `fdm-card-column.png` |
| fdm-card-own | [WebP](../public/img/studio/fdm-card-own.webp) | `fdm-card-own.png` |

Entfernt am 05.12.2026 (nicht mehr verwendet, im Git-Verlauf): fdm-morning, fdm-evening, fdm-gloss, fdm-collection, fdm-hammer-matt,
fdm-hammer-silver sowie die Referenz-Renders `real-*.jpg` und `scene-*.jpg`. Die PNG-Originale dieser sechs Motive waren nie im Git
(`.gitignore`: `public/img/studio/*.png`); sie liegen mit den übrigen Originalen auf dem Testserver unter
`/root/formsam-originale/img-studio/`.

## Exakte Prompts

### fdm-hammer-copper

Referenz: `public/img/studio/scene-hammer-copper.jpg` (Render, entfernt am 05.12.2026, im Git-Verlauf)

Use case: product-mockup. Make a premium REAL MACRO PHOTOGRAPH of this actual 3D-printed hammered vase using the attached CGI render as a strict shape/dent reference only. Preserve the bottle shoulder, broad rounded belly and shallow irregular hammered concave cells. Radically change the reference's smooth rendering material: this is FDM PRINTED PLA, not metal or clay. At macro magnification individual evenly spaced 0.20mm HORIZONTAL deposited filament layers MUST be clearly resolved as dozens of continuous fine stacked extrusion ridges crossing the dents and their edges. These are thin horizontal manufacturing lines, not deep decorative grooves. Small real layer-to-layer irregularities, no severe defects. This should immediately read as a beautiful high-quality 3D print with an interesting tactile hammered pattern. Close cropped shoulder/belly, vase fills 90% of frame, raking studio light reveals texture, sharp macro focus, softly blurred backdrop. Sophisticated editorial material study, portrait 4:5. No text, logos, watermark, hands or tools. Do not invent holes or new geometry. Material: copper-colored SILK PLA filament. Warm satin pearlescent plastic sheen running across visible print lines. NEVER shiny actual metal, polished copper, hammered copper sheet, glaze or resin. Smoky olive background, amber side light and soft neutral fill; restrained highlights.

### fdm-voronoi

Referenz: `public/img/studio/scene-skeleton.jpg` (Render, entfernt am 05.12.2026, im Git-Verlauf)

Use case: ads-marketing. The attached render is a strict PRODUCT GEOMETRY reference. Feature ONLY the foreground IVORY open-cell bottle vase, remove the sage background vase. Preserve the exact rounded bottle silhouette, narrow cylindrical neck, solid bottom and rim, and the irregular rounded polygonal Voronoi THROUGH-HOLES with connected webs from the reference. It is an open hollow lattice, light passes through front and back cells; no solid interior liner. Place the full vase alone on a light travertine block against an olive limewashed gallery wall. Bright afternoon side sunlight casts its beautiful cellular shadow. Camera closer, vase fills 85% height, natural depth, fine detail on the struts. Matte ivory PLA. Every vase is visibly FDM 3D PRINTED PLA: clearly resolved consistent fine HORIZONTAL 0.20 mm stacked extrusion layers, including on vertical decorative ribs, inside rims and all exposed edges. Real printed polymer texture, slight authentic print irregularities, no ceramic, clay, plaster, resin, polished metal, glaze or smooth CGI surfaces. Directional raking light emphasizes the fine horizontal manufacturing lines. Keep the exact production geometry from the reference; do not redesign it. Photoreal high-end product campaign, no text, logos, watermark, people. Portrait 4:5.

### fdm-fjord

Referenz: `public/img/studio/scene-coral.jpg` (Render, entfernt am 05.12.2026, im Git-Verlauf)

Use case: ads-marketing. The attached render is a strict PRODUCT GEOMETRY reference. Feature ONLY the tall foreground sage-green vase, remove the rounded bottle behind it. Preserve its near-cylindrical silhouette with gently undulating lobes and fine continuous flowing S-curved vertical fins, circular open top, short smooth foot, proportions and limited relief depth exactly as shown. No branching coral texture, no holes, no dramatic invented waves or exaggerated fins. Place the full vase alone on smoked oak in a sophisticated Japandi alcove, natural ivory plaster and soft afternoon window shadow. Beautiful neutral side lighting reveals both flowing ribs and horizontal manufacturing lines. Matte sage PLA, full vase fills 85% of frame. Every vase is visibly FDM 3D PRINTED PLA: clearly resolved consistent fine HORIZONTAL 0.20 mm stacked extrusion layers, including on vertical decorative ribs, inside rims and all exposed edges. Real printed polymer texture, slight authentic print irregularities, no ceramic, clay, plaster, resin, polished metal, glaze or smooth CGI surfaces. Directional raking light emphasizes the fine horizontal manufacturing lines. Keep the exact production geometry from the reference; do not redesign it. Photoreal high-end product campaign, no text, logos, watermark, people. Portrait 4:5.

### fdm-card-twist

Referenz: `public/img/studio/real-twist.jpg` (Render, entfernt am 05.12.2026, im Git-Verlauf)

Use case: product-mockup. Convert the attached exact production vase geometry reference to a premium photoreal catalog photograph of a real FDM 3D printed product. Subject: terracotta-colored matte PLA bottle, broad belly and narrow straight neck, fine diagonal spiral ribs. Preserve EXACT silhouette, proportions, opening, decorative ribs and color from this reference. Do not exaggerate relief, redesign rim, change neck, add perforations or invent texture patterns. MATERIAL is visibly 3D PRINTED MATTE PLA: clearly resolved evenly spaced fine HORIZONTAL 0.20 mm stacked extruded filament layers must wrap across every rib and inside rim. Horizontal print layers intersect the vertical/diagonal decorative ribs; they are not themselves decorative coarse rings. Dry polymer, slight authentic layer variation, never clay, ceramic, plaster, glaze, resin or perfectly smooth CGI. Full product centered filling 85% height with clean breathing space. Pale warm cream seamless studio tabletop/backdrop, elegant softly directional daylight from left plus raking light to show manufacturing texture, subtle natural shadow to right. Sharp professional product photography, tactile close focus, quiet consistent art direction. Portrait 4:5, no props, flowers, text, watermark, logos or people.

### fdm-card-orbit

Referenz: `public/img/studio/real-orbit.jpg` (Render, entfernt am 05.12.2026, im Git-Verlauf)

Use case: product-mockup. Convert the attached exact production vase geometry reference to a premium photoreal catalog photograph of a real FDM 3D printed product. Subject: sage green matte PLA rounded small bottle, short flared open neck and vertical soft waves. Preserve EXACT silhouette, proportions, opening, decorative ribs and color from this reference. Do not exaggerate relief, redesign rim, change neck, add perforations or invent texture patterns. MATERIAL is visibly 3D PRINTED MATTE PLA: clearly resolved evenly spaced fine HORIZONTAL 0.20 mm stacked extruded filament layers must wrap across every rib and inside rim. Horizontal print layers intersect the vertical/diagonal decorative ribs; they are not themselves decorative coarse rings. Dry polymer, slight authentic layer variation, never clay, ceramic, plaster, glaze, resin or perfectly smooth CGI. Full product centered filling 85% height with clean breathing space. Pale warm cream seamless studio tabletop/backdrop, elegant softly directional daylight from left plus raking light to show manufacturing texture, subtle natural shadow to right. Sharp professional product photography, tactile close focus, quiet consistent art direction. Portrait 4:5, no props, flowers, text, watermark, logos or people.

### fdm-card-flow

Referenz: `public/img/studio/real-flow.jpg` (Render, entfernt am 05.12.2026, im Git-Verlauf)

Use case: product-mockup. Convert the attached exact production vase geometry reference to a premium photoreal catalog photograph of a real FDM 3D printed product. Subject: ivory matte PLA hourglass vase, narrow waist, broad round top and base, fine straight vertical lamellae. Preserve EXACT silhouette, proportions, opening, decorative ribs and color from this reference. Do not exaggerate relief, redesign rim, change neck, add perforations or invent texture patterns. MATERIAL is visibly 3D PRINTED MATTE PLA: clearly resolved evenly spaced fine HORIZONTAL 0.20 mm stacked extruded filament layers must wrap across every rib and inside rim. Horizontal print layers intersect the vertical/diagonal decorative ribs; they are not themselves decorative coarse rings. Dry polymer, slight authentic layer variation, never clay, ceramic, plaster, glaze, resin or perfectly smooth CGI. Full product centered filling 85% height with clean breathing space. Pale warm cream seamless studio tabletop/backdrop, elegant softly directional daylight from left plus raking light to show manufacturing texture, subtle natural shadow to right. Sharp professional product photography, tactile close focus, quiet consistent art direction. Portrait 4:5, no props, flowers, text, watermark, logos or people.

### fdm-card-drop

Referenz: `public/img/studio/real-drop.jpg` (Render, entfernt am 05.12.2026, im Git-Verlauf)

Use case: product-mockup. Convert the attached exact production vase geometry reference to a premium photoreal catalog photograph of a real FDM 3D printed product. Subject: dusty blue matte PLA teardrop vase with fine spiralling diagonal ribs. Preserve EXACT silhouette, proportions, opening, decorative ribs and color from this reference. Do not exaggerate relief, redesign rim, change neck, add perforations or invent texture patterns. MATERIAL is visibly 3D PRINTED MATTE PLA: clearly resolved evenly spaced fine HORIZONTAL 0.20 mm stacked extruded filament layers must wrap across every rib and inside rim. Horizontal print layers intersect the vertical/diagonal decorative ribs; they are not themselves decorative coarse rings. Dry polymer, slight authentic layer variation, never clay, ceramic, plaster, glaze, resin or perfectly smooth CGI. Full product centered filling 85% height with clean breathing space. Pale warm cream seamless studio tabletop/backdrop, elegant softly directional daylight from left plus raking light to show manufacturing texture, subtle natural shadow to right. Sharp professional product photography, tactile close focus, quiet consistent art direction. Portrait 4:5, no props, flowers, text, watermark, logos or people.

### fdm-card-column

Referenz: `public/img/studio/real-column.jpg` (Render, entfernt am 05.12.2026, im Git-Verlauf)

Use case: product-mockup. Convert the attached exact production vase geometry reference to a premium photoreal catalog photograph of a real FDM 3D printed product. Subject: mustard yellow matte PLA near-cylindrical vase with many fine straight vertical faceted ribs. Preserve EXACT silhouette, proportions, opening, decorative ribs and color from this reference. Do not exaggerate relief, redesign rim, change neck, add perforations or invent texture patterns. MATERIAL is visibly 3D PRINTED MATTE PLA: clearly resolved evenly spaced fine HORIZONTAL 0.20 mm stacked extruded filament layers must wrap across every rib and inside rim. Horizontal print layers intersect the vertical/diagonal decorative ribs; they are not themselves decorative coarse rings. Dry polymer, slight authentic layer variation, never clay, ceramic, plaster, glaze, resin or perfectly smooth CGI. Full product centered filling 85% height with clean breathing space. Pale warm cream seamless studio tabletop/backdrop, elegant softly directional daylight from left plus raking light to show manufacturing texture, subtle natural shadow to right. Sharp professional product photography, tactile close focus, quiet consistent art direction. Portrait 4:5, no props, flowers, text, watermark, logos or people.

### fdm-card-own

Referenz: `public/img/studio/real-own.jpg` (Render, entfernt am 05.12.2026, im Git-Verlauf)

Use case: product-mockup. Convert the attached exact production vase geometry reference to a premium photoreal catalog photograph of a real FDM 3D printed product. Subject: lavender matte PLA custom-profile vase, rounded lower belly, narrow upper-middle waist, flaring straight broad top, fine vertical ribs. Preserve EXACT silhouette, proportions, opening, decorative ribs and color from this reference. Do not exaggerate relief, redesign rim, change neck, add perforations or invent texture patterns. MATERIAL is visibly 3D PRINTED MATTE PLA: clearly resolved evenly spaced fine HORIZONTAL 0.20 mm stacked extruded filament layers must wrap across every rib and inside rim. Horizontal print layers intersect the vertical/diagonal decorative ribs; they are not themselves decorative coarse rings. Dry polymer, slight authentic layer variation, never clay, ceramic, plaster, glaze, resin or perfectly smooth CGI. Full product centered filling 85% height with clean breathing space. Pale warm cream seamless studio tabletop/backdrop, elegant softly directional daylight from left plus raking light to show manufacturing texture, subtle natural shadow to right. Sharp professional product photography, tactile close focus, quiet consistent art direction. Portrait 4:5, no props, flowers, text, watermark, logos or people.

## Modellprüfung

Voronoi und Fjordwelle sind eigene parametrische Geometrien. Die Voronoi-Vase hat echte Durchbrüche; bei Eierbechern bleibt die Mulde geschlossen. Die ursprünglichen Muster werden nicht verändert. Details und Prüfung stehen in [studio-redesign.md](studio-redesign.md). Ein physischer Probedruck der neuen Muster steht aus. Voronoi erfordert eine Brücken-/Stützenprüfung im Slicer.
