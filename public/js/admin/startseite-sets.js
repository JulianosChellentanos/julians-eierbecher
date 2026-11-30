// formsam Studio — Bereich „Startseite“: Sets (2–4 freigegebene Galerie-Entwürfe, Name, Beschreibung, optionales Label, aktiv). Team designs.
// Klassisches Skript nach js/admin/startseite.js: Formular in #st-sets, Anmeldung über startseiteTeil({ schluessel: [sets], fuellen(st), patch() }).
// patch() liefert nur die eigenen Teile von settings.startseite (Prüfung: lib/startseite.js setsAus — 2–4 vorhandene Entwürfe, höchstens 6 Sets):
//   sets: null = Startbestand (Trio und Duo aus den formsam-Entwürfen, ohne Label) · [] = bewusst keine Sets · [{ id, name, beschreibung,
//   label, eintraege: [Galerie-IDs], aktiv }] = eigene. Preis im Shop = Summe der Entwürfe (pricing.js), Mengenrabatt nur je gleichem Design.
// Entwürfe zur Auswahl: freigegebene Einträge aus „Galerie-Entwürfe“ (GALERIE aus admin.js, lädt bei Bedarf nach). Texte nur maskiert (esc).
'use strict';

const ST_SETS_MAX = 6, ST_SET_TEILE = 4;
let stSets = null;           // { modus: 'start' | 'eigene' | 'keine', liste: [...] } — null = Formular noch nie gefüllt
const stSetId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
/** Freigegebene Entwürfe für die Auswahl (formsam-Entwürfe zuerst, dann nach Reihenfolge) */
const stSetsEntwuerfe = () => (Array.isArray(GALERIE) ? GALERIE : []).filter((e) => e && e.status === 'frei')
  .sort((a, b) => (!!a.ownerUserId - !!b.ownerUserId) || ((Number(a.sort) || 0) - (Number(b.sort) || 0)) || String(a.titel).localeCompare(String(b.titel), 'de'));
/** Startbestand wie der Server (lib/startseite.js startbestandSets): Trio aus den ersten drei, Duo aus den nächsten zwei formsam-Entwürfen */
function stSetsStartbestand() {
  const ids = stSetsEntwuerfe().filter((e) => !e.ownerUserId).map((e) => e.id);
  const out = [];
  if (ids.length >= 3) out.push({ id: stSetId(), name: 'Trio', beschreibung: 'Drei Vasen aus den formsam-Entwürfen, zusammen bestellbar.', label: '', eintraege: ids.slice(0, 3), aktiv: true });
  if (ids.length >= 5) out.push({ id: stSetId(), name: 'Duo', beschreibung: 'Zwei Vasen, die zueinander passen.', label: '', eintraege: ids.slice(3, 5), aktiv: true });
  return out;
}
/** Werte aus dem Formular in stSets übernehmen (vor jedem Neuzeichnen und für patch) */
function stSetsLesen() {
  if (!stSets) return;
  const modus = document.querySelector('input[name="st-sets-modus"]:checked')?.value;
  if (modus) stSets.modus = modus;
  stSets.liste = [...document.querySelectorAll('#st-sets-liste [data-st-set]')].map((box) => {
    const v = (k) => box.querySelector(`[data-st-feld="${k}"]`);
    return {
      id: box.dataset.stSet, name: v('name').value.trim(), beschreibung: v('beschreibung').value.trim(), label: v('label').value.trim(), aktiv: v('aktiv').checked,
      eintraege: [...box.querySelectorAll('[data-st-teil]')].map((s) => s.value).filter(Boolean),
    };
  });
}
function stSetHTML(s, i, n) {
  const entwuerfe = stSetsEntwuerfe();
  const option = (wahl) => {
    const bekannt = entwuerfe.some((e) => e.id === wahl);
    // nicht (mehr) freigegeben bzw. gelöscht: bleibt gewählt (der Server nimmt einen schon gespeicherten Entwurf an), fällt im Shop aber weg
    const gibts = Array.isArray(GALERIE) ? GALERIE.some((e) => e?.id === wahl) : true;
    const fremd = wahl && !bekannt ? `<option value="${esc(wahl)}" selected>${esc(wahl)} – ${gibts ? 'nicht (mehr) freigegeben' : 'gibt es nicht mehr'}, fällt im Shop weg</option>` : '';
    return `<option value="">— kein Entwurf —</option>${fremd}${entwuerfe.map((e) => `<option value="${esc(e.id)}"${e.id === wahl ? ' selected' : ''}>${esc(e.titel)} · ${e.ownerUserId ? `von ${esc(e.alias || '')}` : 'formsam'} (${esc(e.id)})</option>`).join('')}`;
  };
  const id = esc(s.id);
  return `<div class="st-set" data-st-set="${id}">
    <div class="st-set-kopf"><b>Set ${i + 1}</b>
      <label class="inline"><input type="checkbox" data-st-feld="aktiv"${s.aktiv !== false ? ' checked' : ''}> im Shop zeigen</label>
      <span class="st-set-knoepfe"><button type="button" class="mini ghost" data-st-set-akt="hoch" data-id="${id}"${i ? '' : ' disabled'} aria-label="Set ${i + 1} nach oben">↑</button><button type="button" class="mini ghost" data-st-set-akt="runter" data-id="${id}"${i < n - 1 ? '' : ' disabled'} aria-label="Set ${i + 1} nach unten">↓</button><button type="button" class="mini danger" data-st-set-akt="weg" data-id="${id}">Entfernen</button></span></div>
    <div class="grid">
      <label><span>Name</span><input data-st-feld="name" maxlength="40" value="${esc(s.name || '')}" placeholder="z. B. Trio" autocomplete="off"></label>
      <label><span>Label <small>optional, nur wenn es stimmt – z. B. „Neue Farben“</small></span><input data-st-feld="label" maxlength="30" value="${esc(s.label || '')}" autocomplete="off"></label>
      <label class="wide"><span>Beschreibung <small>ein kurzer Satz</small></span><input data-st-feld="beschreibung" maxlength="200" value="${esc(s.beschreibung || '')}" autocomplete="off"></label>
      ${Array.from({ length: ST_SET_TEILE }, (_, k) => `<label><span>Entwurf ${k + 1}${k < 2 ? '' : ' <small>optional</small>'}</span><select data-st-teil="${k}">${option(s.eintraege?.[k] || '')}</select></label>`).join('')}
    </div>
  </div>`;
}
function stSetsRender() {
  const box = $('#st-sets');
  if (!box || !stSets) return;
  const n = stSets.liste.length, eigene = stSets.modus === 'eigene';
  const ohneGalerie = !Array.isArray(GALERIE);
  box.innerHTML = `<div class="card" id="st-sets-karte">
    <h2>🧺 Sets <small>— Abschnitt „Sets“ der Startseite</small></h2>
    <p class="muted">Ein Set sind 2 bis 4 freigegebene Entwürfe aus „Galerie-Entwürfe“. Der Preis im Shop ist die Summe der Entwürfe (Mengenrabatt nur je gleichem Design); „Set in den Warenkorb“ legt alle auf einmal ab. Labels wie „Bestseller“ oder „Beliebtes Set“ nur setzen, wenn sie stimmen.</p>
    <div class="row st-sets-modus" role="radiogroup" aria-label="Sets auf der Startseite">
      <label class="inline"><input type="radio" name="st-sets-modus" value="start"${stSets.modus === 'start' ? ' checked' : ''}> Startbestand <small class="muted">(Trio und Duo aus den formsam-Entwürfen, ohne Label)</small></label>
      <label class="inline"><input type="radio" name="st-sets-modus" value="eigene"${eigene ? ' checked' : ''}> Eigene Sets</label>
      <label class="inline"><input type="radio" name="st-sets-modus" value="keine"${stSets.modus === 'keine' ? ' checked' : ''}> Keine Sets <small class="muted">(Abschnitt aus)</small></label>
    </div>
    ${ohneGalerie ? '<p class="muted">Lade die Galerie-Entwürfe …</p>' : ''}
    <div id="st-sets-liste"${eigene ? '' : ' hidden'}>${stSets.liste.map((s, i) => stSetHTML(s, i, n)).join('')}
      <div class="row" style="margin-top:12px"><button type="button" class="ghost" data-st-set-akt="neu"${n >= ST_SETS_MAX ? ' disabled' : ''}>+ Set hinzufügen</button>
        <button type="button" class="ghost" data-st-set-akt="start">Startbestand als Vorlage übernehmen</button>
        <span class="muted">${n}/${ST_SETS_MAX} Sets</span></div>
    </div>
  </div>`;
}
startseiteTeil({
  schluessel: ['sets'],
  fuellen(st) {
    const s = st.sets;
    stSets = { modus: s === null || s === undefined ? 'start' : s.length ? 'eigene' : 'keine', liste: Array.isArray(s) ? s.map((x) => ({ ...x, eintraege: [...(x.eintraege || [])] })) : [] };
    stSetsRender();
    if (!Array.isArray(GALERIE) && typeof loadGalerieAdmin === 'function') loadGalerieAdmin().then(() => { stSetsLesen(); stSetsRender(); }).catch(() => {});
  },
  patch() {
    if (!stSets || !$('#st-sets-karte')) return null;   // Formular noch nie gefüllt → nichts mitschicken
    stSetsLesen();
    if (stSets.modus === 'start') return { sets: null };
    if (stSets.modus === 'keine') return { sets: [] };
    return { sets: stSets.liste.map(({ id, name, beschreibung, label, eintraege, aktiv }) => ({ id, name, beschreibung, label, eintraege, aktiv })) };
  },
});
document.addEventListener('change', (ev) => {
  if (ev.target.name === 'st-sets-modus' && stSets) {
    stSetsLesen();
    if (stSets.modus === 'eigene' && !stSets.liste.length) stSets.liste = stSetsStartbestand();
    stSetsRender();
  }
});
document.addEventListener('click', (ev) => {
  const b = ev.target.closest?.('[data-st-set-akt]');
  if (!b || !stSets) return;
  stSetsLesen();
  const i = stSets.liste.findIndex((s) => s.id === b.dataset.id), l = stSets.liste;
  switch (b.dataset.stSetAkt) {
    case 'neu': if (l.length < ST_SETS_MAX) l.push({ id: stSetId(), name: '', beschreibung: '', label: '', eintraege: [], aktiv: true }); break;
    case 'start': {
      const vorlage = stSetsStartbestand();
      if (!vorlage.length) { toast('Für den Startbestand braucht es mindestens drei freigegebene formsam-Entwürfe.', 'err'); return; }
      if (l.length && !confirm('Die Sets hier durch den Startbestand (Trio, Duo) ersetzen?')) return;
      stSets.liste = vorlage;
      break;
    }
    case 'weg': if (i >= 0) l.splice(i, 1); break;
    case 'hoch': if (i > 0) [l[i - 1], l[i]] = [l[i], l[i - 1]]; break;
    case 'runter': if (i >= 0 && i < l.length - 1) [l[i + 1], l[i]] = [l[i], l[i + 1]]; break;
    default: return;
  }
  stSetsRender();
  setDirty(true);
  if (b.dataset.stSetAkt === 'neu') [...document.querySelectorAll('#st-sets-liste [data-st-set] [data-st-feld="name"]')].pop()?.focus();
});
// Gestaltung der Set-Karten (nur dieser Teil; Grundstile aus admin.html)
document.head.insertAdjacentHTML('beforeend', `<style>
  #st-sets .st-sets-modus { flex-wrap: wrap; gap: 8px 22px; margin: 12px 0 4px; }
  #st-sets .st-set { margin-top: 14px; padding: 14px 16px 16px; border: 1px solid var(--line); border-radius: 12px; }
  #st-sets .st-set-kopf { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; margin-bottom: 10px; }
  #st-sets .st-set-knoepfe { display: inline-flex; gap: 6px; margin-left: auto; }
  #st-sets .st-set .wide { grid-column: 1 / -1; }
</style>`);
