// formsam Studio — Bereich „Startseite“: Kundenstimmen (mit Pflichthinweis § 5b Abs. 3 UWG), Siegel/Presse, beworbener Gutschein-Code,
// Abschnitt „Zuhause“ zeigen (Vorgabe aus) und Herkunft seiner Fotos. Team vertrauen.
// Klassisches Skript nach js/admin/startseite.js: Formular in #st-vertrauen, Anmeldung über
// startseiteTeil({ schluessel: [bewertungen, siegel, presse, aktion, zuhause], fuellen(st), patch() }).
// patch() liefert nur die eigenen Teile von settings.startseite (Prüfung: lib/startseite.js); null = Formular nie gefüllt → nichts mitschicken.
// Nutzt aus admin.js: $, $$, esc, DATA, coupons, setDirty, toast, KEY, istWartung, wartungFehler, serverFehler.
'use strict';

const ST_V_QUELLEN = [['mail', 'per E-Mail'], ['bestellung', 'aus einer Bestellung'], ['andere', 'auf anderem Weg']];
// Vorschläge für den Pflichthinweis — die beiden ehrlichen Fälle (§ 5b Abs. 3 UWG: ob und wie geprüft wird, dass die Stimmen von echten Kund:innen stammen)
const ST_V_HINWEIS_GEPRUEFT = 'Wir zeigen nur Kundenstimmen, die wir anhand der Bestellnummer einer Bestellung bei formsam zugeordnet haben.';
const ST_V_HINWEIS_OFFEN = 'Wir prüfen nicht, ob die Kundenstimmen von Personen stammen, die bei formsam gekauft haben. Stimmen mit dem Vermerk „Kauf geprüft“ haben wir anhand der Bestellnummer einer Bestellung zugeordnet.';
let stV = null;   // { hinweis, liste[], siegel[], presse[], code, zuhauseZeigen, kundenfotos } — Arbeitsstand des Formulars
let stVLogos = [];   // /api/gallery-Dateien der Kategorie „logo“

const stVId = () => { let s = ''; while (s.length < 8) s += Math.random().toString(36).slice(2); return s.slice(0, 8); };
const stVHeute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
const stVZahl = (x) => x.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function stVGeruest() {
  const box = $('#st-vertrauen');
  if (!box || box.dataset.fertig) return;
  box.dataset.fertig = '1';
  box.innerHTML = `
  <div class="card" id="st-v-stimmen-karte">
    <h2>⭐ Kundenstimmen <small>— Abschnitt „Bewertungen“, Sterne im Hero und im Fuß</small></h2>
    <p class="muted">Erscheinen nur mit Pflichthinweis und mindestens einer Stimme – vorher zeigt die Startseite nirgends Sterne. <b>Anzahl und Durchschnitt zählen alle Einträge</b>: bitte jede eingegangene Bewertung eintragen, auch die weniger guten, sonst wären Schnitt und Anzahl irreführend. Als Zitat (Vorname, Text, Datum) erscheint eine Stimme nur, wenn die Person der Veröffentlichung zugestimmt hat und „zeigen“ an ist. Nichts erfinden, nichts umformulieren.</p>
    <label style="margin-top:12px"><span>Hinweis zur Prüfung der Kundenstimmen <small>Pflicht (§ 5b Abs. 3 UWG): ob und wie du prüfst, dass die Stimmen von echten Kund:innen stammen — steht sichtbar unter den Bewertungen</small></span>
      <textarea id="st-v-hinweis" rows="3" maxlength="400"></textarea></label>
    <div class="row" style="margin-top:8px"><span class="muted">Vorschlag übernehmen:</span>
      <button type="button" class="ghost mini" data-st-v-vorschlag="geprueft">Alle über Bestellnummer geprüft</button>
      <button type="button" class="ghost mini" data-st-v-vorschlag="offen">Nicht geprüft (einzelne mit Vermerk)</button></div>
    <p class="hint" id="st-v-hinweis-warnung" hidden style="margin-top:10px"></p>
    <p class="muted" id="st-v-summe" style="margin-top:12px"></p>
    <div id="st-v-liste"></div>
    <datalist id="st-v-bestellungen"></datalist>
    <button type="button" class="ghost" data-st-v-neu="stimme" style="margin-top:6px">+ Kundenstimme</button>
  </div>
  <div class="card" id="st-v-nachweise-karte">
    <h2>🏅 Siegel &amp; Presse <small>— schmale Reihe unter den Bewertungen</small></h2>
    <p class="muted">Nur eintragen, was stimmt: Siegel und Auszeichnungen mit Link zum Nachweis (z. B. die Zertifikatsseite), Presseberichte mit Link zum Artikel, falls er online steht. Ein Eintrag erscheint erst mit Häkchen „bestätigt“. Logos als JPG, PNG oder WebP hochladen – sie liegen dann unter „Produktfotos &amp; Galerie“ mit dem Zeichen „logo“ und erscheinen nicht in der Foto-Galerie.</p>
    <div class="row" style="margin-top:10px"><input type="file" id="st-v-logo-datei" accept="image/jpeg,image/png,image/webp" aria-label="Logo-Datei"><button type="button" class="ghost" id="st-v-logo-hoch">⬆ Logo hochladen</button></div>
    <h3 style="margin:18px 0 6px">Siegel und Auszeichnungen</h3>
    <div id="st-v-siegel"></div>
    <button type="button" class="ghost mini" data-st-v-neu="siegel">+ Siegel</button>
    <h3 style="margin:18px 0 6px">Presse</h3>
    <div id="st-v-presse"></div>
    <button type="button" class="ghost mini" data-st-v-neu="presse">+ Pressebericht</button>
  </div>
  <div class="card" id="st-v-code-karte">
    <h2>🏷️ Gutschein auf der Startseite <small>— Aktionsleiste und Aktionsblock</small></h2>
    <p class="muted">Läuft eine Aktion (🔥 Aktionen), zeigen Leiste und Block sie mit Prozent, Geltungsbereich und Ende. Ohne Aktion können sie einen Gutschein-Code bewerben – mit seinen echten Bedingungen (Wert, Mindestbestellwert, gültig bis, kombinierbar mit Aktionen). Gezeigt wird er nur, solange er aktiv und nicht abgelaufen ist und keine Einlösegrenze hat. Ohne beides steht dort ein neutraler Satz zu Herkunft und Lieferzeit.</p>
    <label style="margin-top:10px;max-width:420px"><span>Beworbener Code</span><select id="st-v-code"></select></label>
    <p class="hint" id="st-v-code-warnung" hidden style="margin-top:10px"></p>
  </div>
  <div class="card" id="st-v-zuhause-karte">
    <h2>🏡 Fotos „bei dir zuhause“ <small>— Galerie-Fotos aus „Produktfotos &amp; Galerie“</small></h2>
    <label class="inline" style="margin-top:6px"><input type="checkbox" id="st-v-zuhause-zeigen"> Abschnitt auf der Startseite zeigen</label>
    <p class="muted" style="margin-top:6px">Ohne Häkchen erscheint der Abschnitt nicht (Vorgabe) – sinnvoll, solange es keine echten Fotos gibt. Mit Häkchen steht er über dem Kontakt-Abschnitt, sobald es Galerie-Fotos gibt. <span id="st-v-fotos-zahl"></span></p>
    <label class="inline" style="margin-top:12px"><input type="checkbox" id="st-v-kundenfotos"> Die Galerie-Fotos zeigen Vasen bei Kund:innen – und sie haben der Veröffentlichung zugestimmt</label>
    <p class="muted" style="margin-top:8px">Mit diesem Häkchen heißt der Abschnitt „formsam bei dir zuhause“, ohne „Zuhause bei formsam“ (eigene Fotos).</p>
  </div>`;

  // Eingaben → Arbeitsstand (admin.js markiert den Bereich bei input/change als ungespeichert)
  box.addEventListener('input', stVEingabe);
  box.addEventListener('change', stVEingabe);
  box.addEventListener('click', (ev) => {
    const neu = ev.target.closest('[data-st-v-neu]');
    if (neu) {
      const art = neu.dataset.stVNeu;
      if (art === 'stimme') stV.liste.unshift({ id: stVId(), name: '', text: '', sterne: 5, datum: stVHeute(), quelle: 'mail', bestellNr: '', einwilligung: false, zeigen: true });
      else stV[art].push({ id: stVId(), name: '', url: '', bild: '', text: '', bestaetigt: false });
      setDirty(true); stVRender();
      const erstes = art === 'stimme' ? $('#st-v-liste [data-st-v-feld="name"]') : $$(`#st-v-${art} [data-st-v-feld="name"]`).pop();
      erstes?.focus();
      return;
    }
    const weg = ev.target.closest('[data-st-v-weg]');
    if (weg) {
      const [art, i] = weg.dataset.stVWeg.split(':');
      const liste = art === 'stimme' ? stV.liste : stV[art];
      const e = liste[+i];
      if (!e) return;
      if ((e.name || e.text) && !confirm(`${art === 'stimme' ? 'Kundenstimme' : art === 'siegel' ? 'Siegel' : 'Pressebericht'}${e.name ? ` „${e.name}“` : ''} entfernen?`)) return;
      liste.splice(+i, 1); setDirty(true); stVRender();
      return;
    }
    const vorschlag = ev.target.closest('[data-st-v-vorschlag]');
    if (vorschlag) {
      $('#st-v-hinweis').value = vorschlag.dataset.stVVorschlag === 'geprueft' ? ST_V_HINWEIS_GEPRUEFT : ST_V_HINWEIS_OFFEN;
      stV.hinweis = $('#st-v-hinweis').value; setDirty(true); stVPruefen();
    }
  });
  $('#st-v-logo-hoch').addEventListener('click', stVLogoHoch);
}

/** Eingabe in einem Feld → Arbeitsstand; Listenfelder tragen data-st-v-art/-i/-feld */
function stVEingabe(ev) {
  const t = ev.target;
  if (!stV || !t) return;
  if (t.id === 'st-v-hinweis') stV.hinweis = t.value;
  else if (t.id === 'st-v-code') stV.code = t.value;
  else if (t.id === 'st-v-kundenfotos') stV.kundenfotos = t.checked;
  else if (t.id === 'st-v-zuhause-zeigen') stV.zuhauseZeigen = t.checked;
  else if (t.dataset.stVFeld) {
    const art = t.dataset.stVArt, i = +t.dataset.stVI, f = t.dataset.stVFeld;
    const e = (art === 'stimme' ? stV.liste : stV[art])?.[i];
    if (!e) return;
    e[f] = t.type === 'checkbox' ? t.checked : f === 'sterne' ? +t.value : t.value;
    // „zeigen“ nur mit Einwilligung möglich
    if (art === 'stimme' && f === 'einwilligung') { const z = $(`[data-st-v-art="stimme"][data-st-v-i="${i}"][data-st-v-feld="zeigen"]`); if (z) z.disabled = !t.checked; }
  } else return;
  stVPruefen();
}

/** Hinweise live: Summe, Pflichthinweis passt zu den Daten, Code wird wirklich gezeigt */
function stVPruefen() {
  if (!stV) return;
  const n = stV.liste.length, sichtbar = stV.liste.filter((e) => e.einwilligung && e.zeigen).length;
  const schnitt = n ? stV.liste.reduce((s, e) => s + (+e.sterne || 0), 0) / n : 0;
  $('#st-v-summe').textContent = n
    ? `${n} ${n === 1 ? 'Stimme' : 'Stimmen'} · Durchschnitt ${stVZahl(Math.round(schnitt * 10) / 10)} von 5 · ${sichtbar} als Zitat sichtbar${stV.hinweis.trim() ? '' : ' · ohne Pflichthinweis erscheint nichts'}`
      // Überschrift wie lib/startseite.js bewertungenOeffentlich (geprueft) und js/ss-vertrauen.js bewertungenTitel (UWG Anhang Nr. 23b)
      + ` · Überschrift „${stV.liste.every((e) => String(e.bestellNr || '').trim()) ? 'Das sagen Kund:innen.' : 'Stimmen zu formsam.'}“ (von „Kund:innen“ spricht sie nur, wenn jede Stimme eine Bestellnummer hat)`
    : 'Noch keine Kundenstimmen – der Abschnitt bleibt ausgeblendet.';
  const w = $('#st-v-hinweis-warnung');
  const ohneNr = stV.liste.filter((e) => !String(e.bestellNr || '').trim()).length;
  if (stV.hinweis.trim() === ST_V_HINWEIS_GEPRUEFT && ohneNr) { w.textContent = `⚠️ ${ohneNr} ${ohneNr === 1 ? 'Stimme hat' : 'Stimmen haben'} keine Bestellnummer – so stimmt der Hinweis nicht. Bestellnummer ergänzen oder den zweiten Vorschlag nehmen.`; w.hidden = false; }
  else if (n && !stV.hinweis.trim()) { w.textContent = '⚠️ Ohne Pflichthinweis zeigt die Startseite keine Bewertungen.'; w.hidden = false; }
  else w.hidden = true;
  const cw = $('#st-v-code-warnung');
  const c = stV.code ? (typeof coupons !== 'undefined' ? coupons : []).find((x) => String(x?.code || '').trim().toUpperCase() === stV.code) : null;
  const grund = !stV.code ? '' : !c ? 'Diesen Code gibt es nicht (mehr).' : !c.active ? 'Der Code ist nicht aktiv.' : c.guthaben ? 'Guthaben-Codes werden nicht beworben.'
    : Number(c.maxEinloesungen) > 0 ? 'Der Code hat eine Einlösegrenze – er wird nicht beworben.' : c.gueltigBis && c.gueltigBis < stVHeute() ? 'Der Code ist abgelaufen.' : '';
  cw.textContent = grund ? `⚠️ ${grund} Die Startseite zeigt ihn nicht.` : '';
  cw.hidden = !grund;
}

function stVRender() {
  if (!stV) return;
  const feld = (art, i, f, inner) => `data-st-v-art="${art}" data-st-v-i="${i}" data-st-v-feld="${f}"${inner || ''}`;
  $('#st-v-hinweis').value = stV.hinweis;
  $('#st-v-liste').innerHTML = stV.liste.map((e, i) => `
    <div class="card flat" style="margin:10px 0;padding:14px 16px">
      <div class="grid">
        <label><span>Vorname <small>so, wie er erscheinen darf</small></span><input ${feld('stimme', i, 'name')} value="${esc(e.name)}" maxlength="40" autocomplete="off"></label>
        <label><span>Datum der Bewertung</span><input type="date" ${feld('stimme', i, 'datum')} value="${esc(e.datum)}" max="${stVHeute()}"></label>
        <label><span>Sterne</span><select ${feld('stimme', i, 'sterne')}>${[5, 4, 3, 2, 1].map((s) => `<option value="${s}"${+e.sterne === s ? ' selected' : ''}>${'★'.repeat(s)}${'☆'.repeat(5 - s)} (${s})</option>`).join('')}</select></label>
        <label><span>Wie kam die Stimme zu dir?</span><select ${feld('stimme', i, 'quelle')}>${ST_V_QUELLEN.map(([k, l]) => `<option value="${k}"${e.quelle === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label><span>Bestellnummer <small>optional → „Kauf geprüft“, nie öffentlich</small></span><input ${feld('stimme', i, 'bestellNr')} value="${esc(e.bestellNr || '')}" list="st-v-bestellungen" placeholder="FS-…" autocomplete="off" style="text-transform:uppercase"></label>
      </div>
      <label style="margin-top:10px"><span>Text der Kundenstimme <small>wörtlich, 10 bis 600 Zeichen, ohne Links</small></span><textarea ${feld('stimme', i, 'text')} rows="3" maxlength="600">${esc(e.text)}</textarea></label>
      <div class="row" style="margin-top:10px">
        <label class="inline"><input type="checkbox" ${feld('stimme', i, 'einwilligung')}${e.einwilligung ? ' checked' : ''}> Einwilligung zur Veröffentlichung liegt vor</label>
        <label class="inline"><input type="checkbox" ${feld('stimme', i, 'zeigen')}${e.zeigen ? ' checked' : ''}${e.einwilligung ? '' : ' disabled'}> als Zitat zeigen</label>
        <button type="button" class="ghost mini right" data-st-v-weg="stimme:${i}" aria-label="Kundenstimme ${i + 1} entfernen">🗑 Entfernen</button>
      </div>
    </div>`).join('') || '<p class="empty">Noch keine Kundenstimmen.</p>';
  const nachweis = (art) => (stV[art].map((e, i) => `
    <div class="card flat" style="margin:8px 0;padding:12px 14px">
      <div class="grid">
        <label><span>Name</span><input ${feld(art, i, 'name')} value="${esc(e.name)}" maxlength="80" autocomplete="off"></label>
        <label><span>${art === 'siegel' ? 'Link zum Nachweis (Pflicht)' : 'Link zum Artikel (optional)'}</span><input type="url" ${feld(art, i, 'url')} value="${esc(e.url || '')}" maxlength="300" placeholder="https://…" autocomplete="off"></label>
        <label><span>Logo <small>optional – sonst steht der Name da</small></span><select ${feld(art, i, 'bild')}><option value="">— ohne Logo —</option>${[...new Set([...stVLogos, ...(e.bild ? [e.bild] : [])])].map((f) => `<option value="${esc(f)}"${f === e.bild ? ' selected' : ''}>${esc(f.split('/').pop())}</option>`).join('')}</select></label>
        <label><span>Zusatz <small>optional, z. B. Jahr oder Ausgabe</small></span><input ${feld(art, i, 'text')} value="${esc(e.text || '')}" maxlength="120" autocomplete="off"></label>
      </div>
      <div class="row" style="margin-top:8px">
        <label class="inline"><input type="checkbox" ${feld(art, i, 'bestaetigt')}${e.bestaetigt ? ' checked' : ''}> ${art === 'siegel' ? 'bestätigt: Das Siegel bzw. die Auszeichnung ist gültig und ich darf es führen' : 'bestätigt: Der Bericht über formsam ist so erschienen'}</label>
        <button type="button" class="ghost mini right" data-st-v-weg="${art}:${i}" aria-label="${art === 'siegel' ? 'Siegel' : 'Pressebericht'} ${i + 1} entfernen">🗑 Entfernen</button>
      </div>
    </div>`).join('') || `<p class="empty">${art === 'siegel' ? 'Keine Siegel.' : 'Keine Presseberichte.'}</p>`);
  $('#st-v-siegel').innerHTML = nachweis('siegel');
  $('#st-v-presse').innerHTML = nachweis('presse');
  // Codes: aktive Rabatt-Gutscheine (kein Guthaben); ein gespeicherter, inzwischen ungeeigneter Code bleibt wählbar (mit Warnung)
  const codes = (typeof coupons !== 'undefined' ? coupons : []).filter((c) => c && !c.guthaben && c.code).map((c) => String(c.code).trim().toUpperCase());
  const alle = [...new Set([...codes, ...(stV.code ? [stV.code] : [])])];
  $('#st-v-code').innerHTML = `<option value="">— keiner —</option>${alle.map((c) => `<option value="${esc(c)}"${c === stV.code ? ' selected' : ''}>${esc(c)}</option>`).join('')}`;
  $('#st-v-zuhause-zeigen').checked = !!stV.zuhauseZeigen;
  $('#st-v-kundenfotos').checked = !!stV.kundenfotos;
  // nur abgeschlossene Bestellungen (Rechnung bzw. Abschluss) — eine abgebrochene Kasse ist kein Kauf (der Server lehnt sie ab)
  $('#st-v-bestellungen').innerHTML = (DATA?.orders || []).filter((o) => o?.orderId && (o.completedAt || o.invoiceNo)).slice(0, 300).map((o) => `<option value="${esc(o.orderId)}">`).join('');
  stVPruefen();
}

/** Logos (Kategorie „logo“) und Zahl der Galerie-Fotos laden */
async function stVBilder() {
  let bilder = [];
  try { bilder = await (await fetch('/api/gallery')).json(); } catch { bilder = []; }
  if (!Array.isArray(bilder)) bilder = [];
  stVLogos = bilder.filter((g) => g?.cat === 'logo').map((g) => g.file);
  const n = bilder.filter((g) => g?.cat === 'galerie').length;
  const z = $('#st-v-fotos-zahl');
  if (z) z.textContent = `Zurzeit ${n} Galerie-${n === 1 ? 'Foto' : 'Fotos'}${n > 5 ? ' (die Startseite zeigt die ersten fünf)' : ''}.`;
}
async function stVLogoHoch() {
  const f = $('#st-v-logo-datei').files?.[0];
  if (!f) return toast('Bitte eine Logo-Datei wählen', 'err');
  let r;
  try { r = await fetch(`/api/admin/gallery?cat=logo&name=${encodeURIComponent(f.name)}`, { method: 'PUT', headers: { 'x-admin-key': KEY(), 'Content-Type': f.type }, body: f }); } catch {
    return toast('❌ Logo nicht hochgeladen: keine Verbindung', 'err', 6000);
  }
  if (r.status === 401) { setKey(''); return showLogin('auth'); }
  const j = await r.json().catch(() => null);
  if (istWartung(r, j)) return toast(`❌ ${wartungFehler(true)}`, 'err', 8000);
  if (!r.ok || j?.ok === false) return toast(`❌ Logo nicht hochgeladen: ${j?.error || serverFehler(r.status)}`, 'err', 6000);
  $('#st-v-logo-datei').value = '';
  toast('Logo hochgeladen – jetzt beim Eintrag auswählen', 'ok');
  await stVBilder();
  stVRender();
}

startseiteTeil({
  schluessel: ['bewertungen', 'siegel', 'presse', 'aktion', 'zuhause'],
  fuellen(st) {
    stVGeruest();
    const kopie = (x) => (Array.isArray(x) ? x.map((e) => ({ ...e })) : []);
    stV = {
      hinweis: st.bewertungen?.hinweis || '',
      liste: kopie(st.bewertungen?.liste).map((e) => ({ ...e, bestellNr: e.bestellNr || '', einwilligung: e.einwilligung === true, zeigen: e.zeigen !== false })),
      siegel: kopie(st.siegel).map((e) => ({ bild: '', text: '', ...e, bestaetigt: e.bestaetigt === true })),
      presse: kopie(st.presse).map((e) => ({ bild: '', text: '', url: '', ...e, bestaetigt: e.bestaetigt === true })),
      code: st.aktion?.code || '',
      zuhauseZeigen: st.zuhause?.zeigen === true,
      kundenfotos: st.zuhause?.kundenfotos === true,
    };
    stVRender();
    stVBilder().then(stVRender).catch(() => {});
  },
  patch() {
    if (!stV) return null;   // Formular noch nie gefüllt → nichts mitschicken
    const nachweis = (e) => ({ id: e.id, name: String(e.name || '').trim(), url: String(e.url || '').trim(), ...(e.bild ? { bild: e.bild } : {}), ...(String(e.text || '').trim() ? { text: String(e.text).trim() } : {}), bestaetigt: !!e.bestaetigt });
    return {
      bewertungen: {
        hinweis: stV.hinweis.trim(),
        liste: stV.liste.map((e) => ({
          id: e.id, name: String(e.name || '').trim(), text: String(e.text || '').trim(), sterne: +e.sterne, datum: e.datum, quelle: e.quelle,
          ...(String(e.bestellNr || '').trim() ? { bestellNr: String(e.bestellNr).trim().toUpperCase() } : {}), einwilligung: !!e.einwilligung, zeigen: !!e.zeigen,
        })),
      },
      siegel: stV.siegel.map(nachweis),
      presse: stV.presse.map(nachweis),
      aktion: { code: stV.code },
      zuhause: { zeigen: !!stV.zuhauseZeigen, kundenfotos: !!stV.kundenfotos },
    };
  },
});
