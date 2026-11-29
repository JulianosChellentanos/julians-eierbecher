// formsam Studio — Bereich „Empfehlungen“ (Empfehlungsprogramm „Empfehlen & verdienen“) und Provisionen im Bestell-Drawer.
// Klassisches Skript nach admin.js: nutzt dessen api(), toast(), esc(), money(), fmtDT(), DATA, NAV, $/$$ (gemeinsamer globaler Bereich).
// Daten: GET /api/admin/empfehlung → { einstellungen, rev, teilnehmer, auszahlungen, bestellungen: { <ID>: { empfehlung, provisionen } } }
// Speichern über eigene Routen (POST /api/admin/empfehlung/einstellungen | teilnehmer | anlegen | auszahlung) — nicht über die Speichern-Leiste.
// Teilnehmer: auch gelöschte Konten mit noch offener Provision (geloescht: true); Anzeigename änderbar; „Auszahlung anlegen“ für
// gesperrte Teilnehmer, gelöschte Konten oder ein beendetes Programm (Teilbetrag möglich).
// Rollen (admin.js istInhaber, der Server prüft selbst): Einstellungen, eigene Sätze, Sperren, Auszahlungen und CSV nur der Inhaber — die
// Rolle „admin“ sieht den Bereich zum Nachschauen (IBAN/PayPal nur maskiert) und darf Anzeigenamen ändern (Moderation wie in der Galerie).
'use strict';
const empfInhaber = () => (typeof istInhaber === 'function' ? istInhaber() : true);
const EMPF_NUR_INHABER = '<p class="muted" style="margin:8px 0 0">🔒 Ändern kann das nur der Inhaber.</p>';

// Navigation: nach „Anfragen“ (renderNav liest NAV erst nach dem Laden der Seite)
NAV.splice(Math.max(0, NAV.findIndex(([id]) => id === 'anfragen') + 1), 0, ['empfehlung', '🤝', 'Empfehlungen']);

let EMPF = null;          // letzte Antwort von /api/admin/empfehlung
let EMPF_ERR = '';
let EMPF_LAEDT = null;    // laufendes Laden (gleichzeitige Aufrufe teilen es)
let EMPF_AUS_FORM = '';   // Auszahlung, deren Formular „ausgezahlt/ablehnen“ offen ist: '<ID>|ausgezahlt' bzw. '<ID>|ablehnen'
let EMPF_ALIAS_FORM = '';   // Teilnehmer (userId), dessen Anzeigename gerade geändert wird
let EMPF_ANLEGEN_FORM = ''; // Teilnehmer (userId), für den das Formular „Auszahlung anlegen“ offen ist
let EMPF_FUER = '';       // für wen EMPF geladen ist (Benutzer-ID|Rolle) — meldet sich im selben Tab jemand anderes an, wird neu geladen
let EMPF_GEN = 0;         // zählt beim Vergessen hoch: eine noch laufende Antwort für den vorigen Benutzer wird dann verworfen
const EMPF_ART = { guthaben: 'Guthaben-Code', ueberweisung: 'Überweisung', paypal: 'PayPal' };
const EMPF_AUS_STATUS = { offen: 'angefordert', ausgezahlt: 'ausgezahlt', abgelehnt: 'abgelehnt' };
const EMPF_PROV_STATUS = { vorgemerkt: 'vorgemerkt', wartet: 'Haltefrist', auszahlbar: 'auszahlbar', entfaellt: 'entfällt' };
const empfPct = (v) => `${(Number(v) || 0).toLocaleString('de-DE', { maximumFractionDigits: 2 })} %`;
const empfCode = (c) => String(c || '').replace(/^(.{3})(?=.)/, '$1-');
const empfHeute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
const empfKonto = (id) => (EMPF?.teilnehmer || []).find((t) => t.userId === id && !t.geloescht) || (typeof USERS !== 'undefined' ? USERS.find((u) => u.id === id) : null) || null;

const empfWer = () => (typeof ICH !== 'undefined' && ICH ? `${ICH.id}|${ICH.rolle}` : '');
/** Stand vergessen (abgemeldet, anderer Benutzer): volle Bankdaten und Inhaber-Knöpfe bleiben nicht für den Nächsten im Tab stehen */
function empfVergessen() {
  EMPF = null; EMPF_ERR = ''; EMPF_FUER = ''; EMPF_LAEDT = null; EMPF_GEN++;
  EMPF_AUS_FORM = ''; EMPF_ALIAS_FORM = ''; EMPF_ANLEGEN_FORM = '';
  empfZeigen();
}
/** Daten laden (Bereich öffnen, Drawer mit Provisionen, nach jeder Änderung) — leise = ohne Fehler-Toast */
function empfLaden(leise = false) {
  if (EMPF_LAEDT) return EMPF_LAEDT;
  const gen = EMPF_GEN;
  EMPF_FUER = empfWer();   // geladen bzw. gerade geladen für diesen Benutzer
  const lauf = EMPF_LAEDT = (async () => {
    try {
      const r = await api('/api/admin/empfehlung');
      if (gen !== EMPF_GEN) return;   // inzwischen abgemeldet bzw. anderer Benutzer
      if (!r.ok) { EMPF_ERR = r.error || 'Laden fehlgeschlagen'; if (!leise) toast(`❌ ${EMPF_ERR}`, 'err'); }
      else { EMPF = r; EMPF_ERR = ''; }
    } catch (e) { if (gen === EMPF_GEN && e?.message !== 'auth' && e?.message !== 'gebremst') EMPF_ERR = e?.message || 'Laden fehlgeschlagen'; }
    finally { if (EMPF_LAEDT === lauf) EMPF_LAEDT = null; }
    if (gen !== EMPF_GEN) return;
    empfZeigen();
    if (typeof CUR !== 'undefined' && CUR && EMPF?.bestellungen?.[CUR] && typeof renderDrawer === 'function') renderDrawer();
  })();
  return EMPF_LAEDT;
}
/** Antwort einer Änderung übernehmen (die Routen liefern den neuen Stand mit) */
function empfUebernehmen(r, ok) {
  if (!r.ok) { toast(`❌ ${r.error || 'Speichern fehlgeschlagen'}`, 'err', 6000); return false; }
  if (r.teilnehmer) { EMPF = r; EMPF_ERR = ''; EMPF_FUER = empfWer(); }
  if (ok) toast(ok, 'ok');
  empfZeigen();
  return true;
}

function empfEinstellungenHTML(e) {
  const zu = empfInhaber() ? '' : ' disabled';
  return `<div class="card"><h2>⚙️ Einstellungen</h2>
    <label class="inline"><span class="switch"><input type="checkbox" id="empf-aktiv" ${e.aktiv ? 'checked' : ''}${zu}><span></span></span> Empfehlungsprogramm anbieten</label>
    <p class="muted" style="margin:6px 0 12px">Aus: keine Empfehlungslinks, keine neue Teilnahme, keine neuen Provisionen. Gespeicherte Teilnahmen, Provisionen und Auszahlungen bleiben – wer schon Provision hat, sieht sie im Konto weiter und kann sie sich auszahlen lassen.</p>
    <div class="grid">
      <label>Provision Empfehlungslink (%)<input type="number" id="empf-prozent" min="0" max="50" step="0.5" value="${esc(e.prozent)}"${zu}></label>
      <label>Provision Galerie-Entwürfe (%)<input type="number" id="empf-prozent-galerie" min="0" max="50" step="0.5" value="${esc(e.prozentGalerie)}"${zu}></label>
      <label>Haltefrist ab Versand (Tage)<input type="number" id="empf-halte" min="0" max="365" step="1" value="${esc(e.halteTage)}"${zu}></label>
      <label>Auszahlung ab (€)<input type="number" id="empf-mindest" min="0" max="1000" step="0.01" value="${esc(e.mindestAuszahlung)}"${zu}></label>
    </div>
    <p class="muted" style="margin-top:10px">Grundlage je Position: Preis nach Aktion und Mengenrabatt, abzüglich anteiligem Rabatt-Gutschein, ohne Versand, vor Guthaben${DATA?.settings?.company?.kleinunternehmer === false ? ', netto' : ''}. Satz, Grundlage und Haltefrist stehen ab dem Abschluss der Bestellung fest – eine Änderung hier gilt nur für neue Bestellungen. Eigene Sätze je Teilnehmer unten.</p>
    ${empfInhaber() ? '<div class="row" style="margin-top:12px"><button onclick="empfEinstellungenSpeichern()">💾 Einstellungen speichern</button></div>' : EMPF_NUR_INHABER}
  </div>`;
}
function empfAuszahlungenHTML(liste) {
  const offen = liste.filter((a) => a.status === 'offen'), rest = liste.filter((a) => a.status !== 'offen');
  const zeile = (a) => {
    const konto = a.kontoGeloescht ? '<span class="muted">Konto gelöscht</span>' : `${esc(a.name)}<br><small class="muted">${esc(a.email)}</small>`;
    const ziel = a.art === 'ueberweisung' ? (a.ziel ? `<code>${esc(a.ziel)}</code>${a.kontoinhaber ? `<br><small>${esc(a.kontoinhaber)}</small>` : ''}` : `<small class="muted">${esc(a.zielMaskiert || '')}${a.zielGeloeschtAt ? ' (gelöscht)' : ''}</small>`)
      : a.art === 'paypal' ? (a.ziel ? esc(a.ziel) : `<small class="muted">${esc(a.zielMaskiert || '')}${a.zielGeloeschtAt ? ' (gelöscht)' : ''}</small>`) : '—';
    const erledigt = a.status === 'ausgezahlt' ? `${esc(EMPF_ART[a.ausgezahltArt] || a.ausgezahltArt || '')} am ${fmtDate(a.ausgezahltAt)}${a.guthabenCode ? `<br><code>${esc(a.guthabenCode)}</code>` : ''}`
      : a.status === 'abgelehnt' ? `abgelehnt am ${fmtDate(a.abgelehntAt)}` : '';
    const von = a.erledigtVon ? `<br><small class="muted">von ${esc(a.erledigtVon)}</small>` : '';
    let aktion = '';
    if (a.status === 'offen' && !empfInhaber()) aktion = '<small class="muted">🔒 erledigt der Inhaber</small>';
    else if (a.status === 'offen') {
      const form = EMPF_AUS_FORM.startsWith(`${a.id}|`) ? EMPF_AUS_FORM.split('|')[1] : '';
      aktion = form === 'ausgezahlt'
        ? `<div class="row"><select id="empf-aus-art">${['ueberweisung', 'paypal'].map((k) => `<option value="${k}" ${k === a.art ? 'selected' : ''}>${EMPF_ART[k]}</option>`).join('')}</select>
            <input type="date" id="empf-aus-datum" value="${empfHeute()}" max="${empfHeute()}"><input type="text" id="empf-aus-notiz" placeholder="Notiz (optional)" maxlength="300" style="flex:1;min-width:120px"></div>
           <div class="row" style="margin-top:6px"><button class="mini acc" onclick="empfAuszahlung('${esc(a.id)}','ausgezahlt')">✓ Als ausgezahlt markieren</button><button class="mini ghost" onclick="empfAusForm('')">Abbrechen</button></div>`
        : form === 'ablehnen'
          ? `<div class="row"><input type="text" id="empf-aus-notiz" placeholder="Grund (Pflicht)" maxlength="300" style="flex:1;min-width:140px"></div>
           <div class="row" style="margin-top:6px"><button class="mini danger" onclick="empfAuszahlung('${esc(a.id)}','ablehnen')">Ablehnen</button><button class="mini ghost" onclick="empfAusForm('')">Abbrechen</button></div>`
          : `<div class="row">${a.kontoGeloescht ? '' : `<button class="mini acc" onclick="empfAuszahlung('${esc(a.id)}','guthaben')" title="Erzeugt einen Guthaben-Code über den Betrag und schickt ihn an die Konto-E-Mail">🎟️ Guthaben-Code erzeugen &amp; senden</button>`}
              <button class="mini" onclick="empfAusForm('${esc(a.id)}|ausgezahlt')">✓ Ausgezahlt …</button><button class="mini ghost" onclick="empfAusForm('${esc(a.id)}|ablehnen')">Ablehnen …</button></div>`;
    }
    // data-l: Beschriftung, wenn die Tabelle auf dem Handy zu Karten wird (table.cards, wie Bestellungen und Kunden)
    return `<tr><td data-l="Auszahlung">${esc(a.id)}<br><small class="muted">${fmtDT(a.at)}</small></td><td data-l="Teilnehmer">${konto}<br><small class="muted">Code ${esc(empfCode(a.code))}</small></td>
      <td class="num" data-l="Betrag"><b>${money(a.betrag)}</b></td><td data-l="Gewünscht">${esc(EMPF_ART[a.art] || a.art)}${a.angelegt === 'admin' ? ` <small class="muted">(vom Shop angelegt${a.angelegtVon ? ` von ${esc(a.angelegtVon)}` : ''})</small>` : ''}<br>${ziel}</td>
      <td data-l="Status"><span class="badge ${a.status === 'offen' ? 'wr-offen' : a.status === 'ausgezahlt' ? 'wr-erledigt' : 'wr-nicht'}">${esc(EMPF_AUS_STATUS[a.status] || a.status)}</span>${erledigt ? `<br><small>${erledigt}</small>` : ''}${a.status !== 'offen' ? von : ''}${a.notiz ? `<br><small class="muted">${esc(a.notiz)}</small>` : ''}</td>
      <td class="empf-aktion">${aktion}</td></tr>`;
  };
  return `<div class="card"><div class="row" style="margin-bottom:10px"><h2 style="margin:0">💶 Auszahlungen</h2><span class="muted">${offen.length ? `${offen.length} offen` : 'keine offenen'}</span>
      ${empfInhaber() ? '<button class="ghost mini right" onclick="empfCsv()">⬇ CSV</button>' : ''}</div>
    ${liste.length ? `<div class="tbl-wrap"><table class="tight cards"><thead><tr><th>Auszahlung</th><th>Teilnehmer</th><th class="num">Betrag</th><th>Gewünscht</th><th>Status</th><th></th></tr></thead>
      <tbody>${[...offen, ...rest].map(zeile).join('')}</tbody></table></div>
      <p class="muted" style="margin-top:8px">„Guthaben-Code“ legt einen Guthaben-Gutschein (wie aus einer Reklamation) über den Betrag an und schickt ihn an die Konto-E-Mail. IBAN bzw. PayPal-Adresse löscht der Shop 30 Tage nach der Auszahlung; Betrag und Datum bleiben (Beleg).</p>`
      : '<p class="empty">Noch keine Auszahlung angefordert.</p>'}</div>`;
}
function empfTeilnehmerHTML(liste, e) {
  if (!liste.length) return '<div class="card"><h2>👥 Teilnehmer</h2><p class="empty">Noch niemand macht mit.</p></div>';
  const offeneAz = new Set((EMPF?.auszahlungen || []).filter((a) => a.status === 'offen').map((a) => a.userId));
  const zeile = (t) => {
    const s = t.summen || {};
    const id = esc(t.userId);
    const status = t.geloescht ? `<span class="badge wr-nicht">Konto gelöscht</span>${t.gesperrt ? `<br><span class="badge wr-nicht" title="Vor dem Löschen gesperrt – vor einer Auszahlung prüfen, welche Provision auf dem Verstoß beruht">gesperrt${t.gesperrtAt ? ` seit ${fmtDate(t.gesperrtAt)}` : ''}</span>` : ''}`
      : t.gesperrt ? '<span class="badge wr-nicht">gesperrt</span>' : t.aktiv ? '<span class="badge wr-erledigt">aktiv</span>' : `<span class="badge">beendet</span>${t.beendetAt ? `<br><small class="muted">${fmtDate(t.beendetAt)}</small>` : ''}`;
    const konto = t.geloescht ? '<span class="muted">Konto gelöscht</span><br><small class="muted">Provisionen bleiben bis zur Auszahlung</small>'
      : `${esc(t.name)}<br><small class="muted">${esc(t.email)}${t.emailVerified ? ' ✓' : ' (unbestätigt)'}</small>`;
    const alias = t.geloescht ? ''
      : EMPF_ALIAS_FORM === t.userId
        ? `<div class="row" style="gap:6px;flex-wrap:nowrap;margin-top:4px"><input type="text" id="empf-alias-neu" maxlength="30" style="width:150px" value="${esc(t.alias)}" aria-label="Neuer Anzeigename"><button class="mini" onclick="empfAlias('${id}')">OK</button><button class="mini ghost" onclick="empfAliasForm('')">✕</button></div>`
        : `<br><small>„${esc(t.alias)}“ <button class="link" style="font-size:inherit" title="Anzeigenamen ändern (z. B. unpassender Name)" onclick="empfAliasForm('${id}')">ändern</button></small>`;
    const satz = t.geloescht ? '<span class="muted">—</span>'
      : !empfInhaber() ? (t.prozent === null || t.prozent === undefined ? `<span class="muted">Standard</span>` : esc(empfPct(t.prozent)))
      : `<div class="row" style="gap:6px;flex-wrap:nowrap"><input type="number" min="0" max="50" step="0.5" style="width:76px" data-empf-satz="${id}" value="${t.prozent ?? ''}" placeholder="${esc(e.prozent)}" title="Leer = Standard (${esc(empfPct(e.prozent))} Link, ${esc(empfPct(e.prozentGalerie))} Galerie)"><button class="mini ghost" onclick="empfSatz('${id}')">OK</button></div>`;
    const knoepfe = [
      t.geloescht || !empfInhaber() ? '' : `<button class="mini ${t.gesperrt ? '' : 'danger'}" onclick="empfSperre('${id}',${t.gesperrt ? 'false' : 'true'})">${t.gesperrt ? 'Entsperren' : 'Sperren'}</button>`,
      empfInhaber() && s.verfuegbar > 0 && !offeneAz.has(t.userId) && EMPF_ANLEGEN_FORM !== t.userId
        ? `<button class="mini ghost" onclick="empfAnlegenForm('${id}')" title="Offene Auszahlung für diesen Teilnehmer anlegen (z. B. gesperrt, Konto gelöscht, Programm beendet)">💶 Auszahlung …</button>` : '',
    ].filter(Boolean).join(' ');
    let html = `<tr><td data-l="Konto">${konto}</td>
      <td data-l="Code"><code>${esc(empfCode(t.code))}</code>${alias}${t.beigetretenAt ? `<br><small class="muted">seit ${fmtDate(t.beigetretenAt)}</small>` : ''}</td>
      <td data-l="Status">${status}</td>
      <td data-l="Eigener Satz">${satz}</td>
      <td class="num" data-l="Bestellungen">${s.bestellungen || 0}</td>
      <td class="num" data-l="Provisionen"><small>vorgemerkt ${money(s.vorgemerkt)}<br>Haltefrist ${money(s.wartet)}<br><b>auszahlbar ${money(s.verfuegbar)}</b><br>ausgezahlt ${money(s.ausgezahlt)}${s.angefordert ? `<br>angefordert ${money(s.angefordert)}` : ''}${s.entfaellt ? `<br>entfallen ${money(s.entfaellt)}` : ''}</small></td>
      <td class="empf-aktion">${knoepfe ? `<div class="row" style="gap:6px">${knoepfe}</div>` : ''}</td></tr>`;
    if (EMPF_ANLEGEN_FORM === t.userId && empfInhaber()) {
      html += `<tr><td colspan="7"><div class="row" style="gap:8px;align-items:center">
          <label class="inline">Betrag (€) <input type="number" id="empf-anl-betrag" min="0.01" max="${esc(s.verfuegbar)}" step="0.01" style="width:100px" value="${esc(s.verfuegbar)}"></label>
          <select id="empf-anl-art" aria-label="Art der Auszahlung">${t.geloescht ? '' : '<option value="guthaben">Guthaben-Code</option>'}<option value="ueberweisung">Überweisung</option><option value="paypal">PayPal</option></select>
          <input type="text" id="empf-anl-notiz" placeholder="Notiz (optional, z. B. Grund für einen Teilbetrag)" maxlength="300" style="flex:1;min-width:160px">
          <button class="mini acc" onclick="empfAnlegen('${id}')">Anlegen</button><button class="mini ghost" onclick="empfAnlegenForm('')">Abbrechen</button></div>
        <p class="muted" style="margin:6px 0 0">Legt eine offene Auszahlung über höchstens ${money(s.verfuegbar)} an; erledigt wird sie oben unter „Auszahlungen“ wie eine Anforderung (Guthaben-Code, „Ausgezahlt …“). IBAN bzw. PayPal-Adresse kennt der Shop dann nur aus der Nachricht des Teilnehmers.</p></td></tr>`;
    }
    return html;
  };
  return `<div class="card"><h2>👥 Teilnehmer <small class="muted">${liste.length}</small></h2>
    <div class="tbl-wrap"><table class="tight cards"><thead><tr><th>Konto</th><th>Code</th><th>Status</th><th>Eigener Satz %</th><th class="num">Bestellungen</th><th class="num">Provisionen</th><th></th></tr></thead>
    <tbody>${liste.map(zeile).join('')}</tbody></table></div>
    <p class="muted" style="margin-top:8px">${empfInhaber()
    ? 'Eigener Satz gilt für Link und Galerie (leer = Standard). Gesperrte Teilnehmer bekommen keine neuen Provisionen und können keine Auszahlung selbst anfordern; ihr Link gilt nicht – Provisionen, die nicht auf dem Verstoß beruhen, zahlst du über „💶 Auszahlung …“ aus (Teilbetrag möglich). „Konto gelöscht“: Provisionen bleiben an der Bestellung; auszahlen auf Nachricht hin (Nachweis: Code).'
    : 'Eigene Sätze, Sperren und Auszahlungen legt der Inhaber fest; einen unpassenden Anzeigenamen kannst du über „ändern“ ersetzen. „Konto gelöscht“: Provisionen bleiben an der Bestellung, ausgezahlt wird auf Nachricht hin (Nachweis: Code).'}</p></div>`;
}
function empfZeigen() {
  const box = $('#empf-admin');
  const offen = (EMPF?.auszahlungen || []).filter((a) => a.status === 'offen').length;
  const cnt = $('#nav-cnt-empfehlung');
  if (cnt) cnt.textContent = offen || '';
  if (!box) return;
  if (!EMPF) { box.innerHTML = `<p class="empty">${EMPF_ERR ? `❌ ${esc(EMPF_ERR)}` : 'Lade …'}</p>`; return; }
  box.innerHTML = empfEinstellungenHTML(EMPF.einstellungen) + empfAuszahlungenHTML(EMPF.auszahlungen || []) + empfTeilnehmerHTML(EMPF.teilnehmer || [], EMPF.einstellungen);
}

async function empfEinstellungenSpeichern() {
  const zahl = (id) => { const v = $(id).value.trim(); return v === '' ? NaN : Number(v); };
  const einstellungen = { aktiv: $('#empf-aktiv').checked, prozent: zahl('#empf-prozent'), prozentGalerie: zahl('#empf-prozent-galerie'), halteTage: zahl('#empf-halte'), mindestAuszahlung: zahl('#empf-mindest') };
  if (Object.values(einstellungen).some((v) => typeof v === 'number' && !Number.isFinite(v))) return toast('Bitte alle Zahlen ausfüllen – gespeichert wurde nichts.', 'err', 5000);
  const r = await api('/api/admin/empfehlung/einstellungen', { method: 'POST', body: JSON.stringify({ baseRev: DATA?.settings?.rev, einstellungen }) });
  if (r.ok) {
    // gemeinsamer Stand der Einstellungen (rev) — sonst meldete die Speichern-Leiste der übrigen Bereiche „Inzwischen geändert“
    if (DATA?.settings) { DATA.settings.rev = r.rev; DATA.settings.empfehlung = r.einstellungen; }
    if (EMPF) { EMPF.einstellungen = r.einstellungen; EMPF.rev = r.rev; }
    empfZeigen();
    toast(r.einstellungen.aktiv ? 'Empfehlungsprogramm gespeichert – läuft im Shop' : 'Gespeichert – das Empfehlungsprogramm ist aus', 'ok');
  } else toast(`❌ ${r.error || 'Speichern fehlgeschlagen'}${r.code === 'stand' ? ' (Seite neu laden)' : ''}`, 'err', 6000);
}
async function empfSatz(userId) {
  const el = $(`[data-empf-satz="${CSS.escape(userId)}"]`);
  const v = el ? el.value.trim() : '';
  const r = await api('/api/admin/empfehlung/teilnehmer', { method: 'POST', body: JSON.stringify({ userId, prozent: v === '' ? null : Number(v) }) });
  empfUebernehmen(r, v === '' ? 'Satz: Standard' : `Eigener Satz ${empfPct(v)} gespeichert – gilt für neue Bestellungen`);
}
async function empfSperre(userId, gesperrt) {
  const r = await api('/api/admin/empfehlung/teilnehmer', { method: 'POST', body: JSON.stringify({ userId, gesperrt }) });
  empfUebernehmen(r, gesperrt ? 'Teilnehmer gesperrt – sein Link gilt nicht mehr' : 'Teilnehmer entsperrt');
}
function empfAusForm(wert) { EMPF_AUS_FORM = wert; empfZeigen(); }
function empfAliasForm(userId) { EMPF_ALIAS_FORM = userId; empfZeigen(); if (userId) $('#empf-alias-neu')?.focus(); }
async function empfAlias(userId) {
  const alias = $('#empf-alias-neu')?.value ?? '';
  const r = await api('/api/admin/empfehlung/teilnehmer', { method: 'POST', body: JSON.stringify({ userId, alias }) });
  if (empfUebernehmen(r, 'Anzeigename geändert')) { EMPF_ALIAS_FORM = ''; empfZeigen(); }
}
function empfAnlegenForm(userId) { EMPF_ANLEGEN_FORM = userId; empfZeigen(); if (userId) $('#empf-anl-betrag')?.focus(); }
async function empfAnlegen(userId) {
  const v = ($('#empf-anl-betrag')?.value || '').trim();
  const betrag = v === '' ? NaN : Number(v);
  if (!Number.isFinite(betrag) || betrag <= 0) return toast('Bitte einen Betrag über 0 € angeben.', 'err', 5000);
  const body = { userId, betrag, art: $('#empf-anl-art')?.value, notiz: $('#empf-anl-notiz')?.value || '' };
  const r = await api('/api/admin/empfehlung/anlegen', { method: 'POST', body: JSON.stringify(body) });
  if (empfUebernehmen(r, 'Auszahlung angelegt – jetzt oben unter „Auszahlungen“ erledigen')) { EMPF_ANLEGEN_FORM = ''; empfZeigen(); }
}
async function empfAuszahlung(id, aktion) {
  const body = { id, aktion };
  if (aktion !== 'guthaben') body.notiz = $('#empf-aus-notiz')?.value || '';
  if (aktion === 'ausgezahlt') { body.art = $('#empf-aus-art')?.value; body.datum = $('#empf-aus-datum')?.value || ''; }
  const r = await api('/api/admin/empfehlung/auszahlung', { method: 'POST', body: JSON.stringify(body) });
  if (empfUebernehmen(r, { guthaben: 'Guthaben-Code erzeugt und an den Teilnehmer geschickt', ausgezahlt: 'Als ausgezahlt markiert', ablehnen: 'Auszahlung abgelehnt' }[aktion])) EMPF_AUS_FORM = '';
  empfZeigen();
}
async function empfCsv() {
  try {
    const r = await fetch('/api/admin/empfehlung/auszahlungen.csv', { headers: { 'x-admin-key': KEY() } });
    if (!r.ok) throw new Error(`CSV nicht verfügbar (${r.status})`);
    const url = URL.createObjectURL(await r.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: 'formsam-auszahlungen.csv' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60e3);
  } catch (e) { toast(`❌ ${e instanceof TypeError ? 'Keine Verbindung zum Server' : e.message}`, 'err'); }
}

/** Bestell-Drawer: Empfehlung und Provisionen der Bestellung (Status aus /api/admin/empfehlung, sonst wird er nachgeladen) */
function empfDrawerHTML(o) {
  const prov = Array.isArray(o.provisionen) ? o.provisionen : [];
  if (!o.empfehlung && !prov.length) return '';
  const info = EMPF?.bestellungen?.[o.orderId];
  if (!info && !EMPF_LAEDT) empfLaden(true);
  const name = (id) => { const k = empfKonto(id); return k ? `${esc(k.name)}${k.alias ? ` („${esc(k.alias)}“)` : ''}` : '<span class="muted">Konto gelöscht</span>'; };
  const liste = (info?.provisionen || prov).map((p) => {
    const st = p.status ? ` <span class="badge ${p.status === 'auszahlbar' ? 'wr-erledigt' : p.status === 'entfaellt' ? 'wr-nicht' : ''}">${esc(EMPF_PROV_STATUS[p.status] || p.status)}${p.status === 'wartet' && p.frei ? ` bis ${fmtDate(p.frei)}` : ''}</span>` : '';
    const wirksam = p.status && Number(p.betrag) !== Number(p.voll ?? p.betrag) ? ` → wirksam ${money(p.betrag)}` : '';
    return `<li>Position ${Number(p.zeile) + 1} · ${p.art === 'galerie' ? 'Galerie-Entwurf' : 'Empfehlungslink'} · ${name(p.userId)}: ${empfPct(p.prozent)} von ${money(p.basis)} = <b>${money(p.voll ?? p.betrag)}</b>${wirksam}${st}</li>`;
  }).join('');
  const link = o.empfehlung ? `<p>Über den Link von ${name(o.empfehlung.userId)} · Code <code>${esc(empfCode(o.empfehlung.code))}</code></p>` : '';
  const ohne = !prov.length ? `<p class="muted">${o.completedAt ? 'Keine Provision (Programm aus, Teilnahme beendet/gesperrt oder eigene Bestellung).' : 'Provision entsteht erst mit dem Abschluss der Kasse.'}</p>` : '';
  return `<div class="sect"><h3>🤝 Empfehlung</h3>${link}${ohne}${liste ? `<ul style="margin:6px 0 0;padding-left:18px">${liste}</ul>` : ''}
    <p class="muted" style="margin-top:6px;font-size:.78rem">Kunde, Beleg und Bestellmails sehen davon nichts.</p></div>`;
}

// Bereich geöffnet (show() blendet ihn ein) → frisch laden; Zähler offener Auszahlungen nach dem Laden der Seite
document.addEventListener('DOMContentLoaded', () => {
  const pane = $('#pane-empfehlung');
  if (pane) new MutationObserver(() => { if (!pane.hidden) empfLaden(); }).observe(pane, { attributes: true, attributeFilter: ['hidden'] });
  // Nach der Anmeldung (#app sichtbar) einmal leise laden (Zähler; ist der Bereich schon offen, auch seine Ansicht). Meldet sich im selben
  // Tab ein anderer Benutzer bzw. eine andere Rolle an, zuerst den alten Stand vergessen; beim Abmelden sofort (die Ansicht des Inhabers
  // mit vollen Bankdaten bleibt nicht im Tab). Läuft nur die Sitzung ab und derselbe Benutzer meldet sich neu an, bleiben offene Formulare.
  const app = $('#app');
  if (app) {
    new MutationObserver(() => {
      if (app.hidden) { if (typeof ABGEMELDET !== 'undefined' && ABGEMELDET) empfVergessen(); return; }
      if ((EMPF || EMPF_LAEDT) && EMPF_FUER !== empfWer()) empfVergessen();
      if (!EMPF && !EMPF_LAEDT) empfLaden(true);
    }).observe(app, { attributes: true, attributeFilter: ['hidden'] });
  }
});
