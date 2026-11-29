// formsam Studio — Bereich „Empfehlungen“ (Empfehlungsprogramm „Empfehlen & verdienen“) und Provisionen im Bestell-Drawer.
// Klassisches Skript nach admin.js: nutzt dessen api(), toast(), esc(), money(), fmtDT(), DATA, NAV, $/$$ (gemeinsamer globaler Bereich).
// Daten: GET /api/admin/empfehlung → { einstellungen, rev, teilnehmer, auszahlungen, bestellungen: { <ID>: { empfehlung, provisionen } } }
// Speichern über eigene Routen (POST /api/admin/empfehlung/einstellungen | teilnehmer | auszahlung) — nicht über die Speichern-Leiste.
'use strict';

// Navigation: nach „Anfragen“ (renderNav liest NAV erst nach dem Laden der Seite)
NAV.splice(Math.max(0, NAV.findIndex(([id]) => id === 'anfragen') + 1), 0, ['empfehlung', '🤝', 'Empfehlungen']);

let EMPF = null;          // letzte Antwort von /api/admin/empfehlung
let EMPF_ERR = '';
let EMPF_LAEDT = null;    // laufendes Laden (gleichzeitige Aufrufe teilen es)
let EMPF_AUS_FORM = '';   // Auszahlung, deren Formular „ausgezahlt/ablehnen“ offen ist: '<ID>|ausgezahlt' bzw. '<ID>|ablehnen'
const EMPF_ART = { guthaben: 'Guthaben-Code', ueberweisung: 'Überweisung', paypal: 'PayPal' };
const EMPF_AUS_STATUS = { offen: 'angefordert', ausgezahlt: 'ausgezahlt', abgelehnt: 'abgelehnt' };
const EMPF_PROV_STATUS = { vorgemerkt: 'vorgemerkt', wartet: 'Haltefrist', auszahlbar: 'auszahlbar', entfaellt: 'entfällt' };
const empfPct = (v) => `${(Number(v) || 0).toLocaleString('de-DE', { maximumFractionDigits: 2 })} %`;
const empfCode = (c) => String(c || '').replace(/^(.{3})(?=.)/, '$1-');
const empfHeute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
const empfKonto = (id) => (EMPF?.teilnehmer || []).find((t) => t.userId === id) || (typeof USERS !== 'undefined' ? USERS.find((u) => u.id === id) : null) || null;

/** Daten laden (Bereich öffnen, Drawer mit Provisionen, nach jeder Änderung) — leise = ohne Fehler-Toast */
function empfLaden(leise = false) {
  if (EMPF_LAEDT) return EMPF_LAEDT;
  EMPF_LAEDT = (async () => {
    try {
      const r = await api('/api/admin/empfehlung');
      if (!r.ok) { EMPF_ERR = r.error || 'Laden fehlgeschlagen'; if (!leise) toast(`❌ ${EMPF_ERR}`, 'err'); }
      else { EMPF = r; EMPF_ERR = ''; }
    } catch (e) { if (e?.message !== 'auth' && e?.message !== 'gebremst') EMPF_ERR = e?.message || 'Laden fehlgeschlagen'; }
    finally { EMPF_LAEDT = null; }
    empfZeigen();
    if (typeof CUR !== 'undefined' && CUR && EMPF?.bestellungen?.[CUR] && typeof renderDrawer === 'function') renderDrawer();
  })();
  return EMPF_LAEDT;
}
/** Antwort einer Änderung übernehmen (die Routen liefern den neuen Stand mit) */
function empfUebernehmen(r, ok) {
  if (!r.ok) { toast(`❌ ${r.error || 'Speichern fehlgeschlagen'}`, 'err', 6000); return false; }
  if (r.teilnehmer) { EMPF = r; EMPF_ERR = ''; }
  if (ok) toast(ok, 'ok');
  empfZeigen();
  return true;
}

function empfEinstellungenHTML(e) {
  return `<div class="card"><h2>⚙️ Einstellungen</h2>
    <label class="inline"><span class="switch"><input type="checkbox" id="empf-aktiv" ${e.aktiv ? 'checked' : ''}><span></span></span> Empfehlungsprogramm anbieten</label>
    <p class="muted" style="margin:6px 0 12px">Aus: kein Abschnitt im Konto, keine Empfehlungslinks, keine neuen Provisionen. Gespeicherte Teilnahmen, Provisionen und Auszahlungen bleiben.</p>
    <div class="grid">
      <label>Provision Empfehlungslink (%)<input type="number" id="empf-prozent" min="0" max="50" step="0.5" value="${esc(e.prozent)}"></label>
      <label>Provision Galerie-Entwürfe (%)<input type="number" id="empf-prozent-galerie" min="0" max="50" step="0.5" value="${esc(e.prozentGalerie)}"></label>
      <label>Haltefrist ab Versand (Tage)<input type="number" id="empf-halte" min="0" max="365" step="1" value="${esc(e.halteTage)}"></label>
      <label>Auszahlung ab (€)<input type="number" id="empf-mindest" min="0" max="1000" step="0.01" value="${esc(e.mindestAuszahlung)}"></label>
    </div>
    <p class="muted" style="margin-top:10px">Grundlage je Position: Preis nach Aktion und Mengenrabatt, abzüglich anteiligem Rabatt-Gutschein, ohne Versand, vor Guthaben${DATA?.settings?.company?.kleinunternehmer === false ? ', netto' : ''}. Satz und Grundlage stehen ab dem Abschluss der Bestellung fest – eine Änderung hier gilt nur für neue Bestellungen. Eigene Sätze je Teilnehmer unten.</p>
    <div class="row" style="margin-top:12px"><button onclick="empfEinstellungenSpeichern()">💾 Einstellungen speichern</button></div>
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
    let aktion = '';
    if (a.status === 'offen') {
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
    return `<tr><td>${esc(a.id)}<br><small class="muted">${fmtDT(a.at)}</small></td><td>${konto}<br><small class="muted">Code ${esc(empfCode(a.code))}</small></td>
      <td class="num"><b>${money(a.betrag)}</b></td><td>${esc(EMPF_ART[a.art] || a.art)}<br>${ziel}</td>
      <td><span class="badge ${a.status === 'offen' ? 'wr-offen' : a.status === 'ausgezahlt' ? 'wr-erledigt' : 'wr-nicht'}">${esc(EMPF_AUS_STATUS[a.status] || a.status)}</span>${erledigt ? `<br><small>${erledigt}</small>` : ''}${a.notiz ? `<br><small class="muted">${esc(a.notiz)}</small>` : ''}</td>
      <td>${aktion}</td></tr>`;
  };
  return `<div class="card"><div class="row" style="margin-bottom:10px"><h2 style="margin:0">💶 Auszahlungen</h2><span class="muted">${offen.length ? `${offen.length} offen` : 'keine offenen'}</span>
      <button class="ghost mini right" onclick="empfCsv()">⬇ CSV</button></div>
    ${liste.length ? `<div class="tbl-wrap"><table class="tight"><thead><tr><th>Auszahlung</th><th>Teilnehmer</th><th class="num">Betrag</th><th>Gewünscht</th><th>Status</th><th></th></tr></thead>
      <tbody>${[...offen, ...rest].map(zeile).join('')}</tbody></table></div>
      <p class="muted" style="margin-top:8px">„Guthaben-Code“ legt einen Guthaben-Gutschein (wie aus einer Reklamation) über den Betrag an und schickt ihn an die Konto-E-Mail. IBAN bzw. PayPal-Adresse löscht der Shop 30 Tage nach der Auszahlung; Betrag und Datum bleiben (Beleg).</p>`
      : '<p class="empty">Noch keine Auszahlung angefordert.</p>'}</div>`;
}
function empfTeilnehmerHTML(liste, e) {
  if (!liste.length) return '<div class="card"><h2>👥 Teilnehmer</h2><p class="empty">Noch niemand macht mit.</p></div>';
  const zeile = (t) => {
    const s = t.summen || {};
    const status = t.gesperrt ? '<span class="badge wr-nicht">gesperrt</span>' : t.aktiv ? '<span class="badge wr-erledigt">aktiv</span>' : `<span class="badge">beendet</span>${t.beendetAt ? `<br><small class="muted">${fmtDate(t.beendetAt)}</small>` : ''}`;
    return `<tr><td>${esc(t.name)}<br><small class="muted">${esc(t.email)}${t.emailVerified ? ' ✓' : ' (unbestätigt)'}</small></td>
      <td><code>${esc(empfCode(t.code))}</code><br><small>„${esc(t.alias)}“</small><br><small class="muted">seit ${fmtDate(t.beigetretenAt)}</small></td>
      <td>${status}</td>
      <td><div class="row" style="gap:6px;flex-wrap:nowrap"><input type="number" min="0" max="50" step="0.5" style="width:76px" data-empf-satz="${esc(t.userId)}" value="${t.prozent ?? ''}" placeholder="${esc(e.prozent)}" title="Leer = Standard (${esc(empfPct(e.prozent))} Link, ${esc(empfPct(e.prozentGalerie))} Galerie)"><button class="mini ghost" onclick="empfSatz('${esc(t.userId)}')">OK</button></div></td>
      <td class="num">${s.bestellungen || 0}</td>
      <td class="num"><small>vorgemerkt ${money(s.vorgemerkt)}<br>Haltefrist ${money(s.wartet)}<br><b>auszahlbar ${money(s.verfuegbar)}</b><br>ausgezahlt ${money(s.ausgezahlt)}${s.angefordert ? `<br>angefordert ${money(s.angefordert)}` : ''}${s.entfaellt ? `<br>entfallen ${money(s.entfaellt)}` : ''}</small></td>
      <td><button class="mini ${t.gesperrt ? '' : 'danger'}" onclick="empfSperre('${esc(t.userId)}',${t.gesperrt ? 'false' : 'true'})">${t.gesperrt ? 'Entsperren' : 'Sperren'}</button></td></tr>`;
  };
  return `<div class="card"><h2>👥 Teilnehmer <small class="muted">${liste.length}</small></h2>
    <div class="tbl-wrap"><table class="tight"><thead><tr><th>Konto</th><th>Code</th><th>Status</th><th>Eigener Satz %</th><th class="num">Bestellungen</th><th class="num">Provisionen</th><th></th></tr></thead>
    <tbody>${liste.map(zeile).join('')}</tbody></table></div>
    <p class="muted" style="margin-top:8px">Eigener Satz gilt für Link und Galerie (leer = Standard). Gesperrte Teilnehmer bekommen keine neuen Provisionen und können keine Auszahlung anfordern; ihr Link gilt nicht.</p></div>`;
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
  // Nach der Anmeldung (#app sichtbar) einmal leise für den Zähler laden
  const app = $('#app');
  if (app) new MutationObserver(() => { if (!app.hidden && !EMPF && !EMPF_LAEDT) empfLaden(true); }).observe(app, { attributes: true, attributeFilter: ['hidden'] });
});
