// formsam Studio — Bereich „Empfehlungen“ (Empfehlungsprogramm „Empfehlen & verdienen“) und Provisionen im Bestell-Drawer.
// Klassisches Skript nach admin.js: nutzt dessen api(), toast(), esc(), money(), fmtDT(), DATA, NAV, $/$$ (gemeinsamer globaler Bereich).
// Daten: GET /api/admin/empfehlung → { einstellungen, rev, teilnehmer, auszahlungen, bestellungen: { <ID>: { empfehlung, provisionen } } }
// Speichern über eigene Routen (POST /api/admin/empfehlung/einstellungen | teilnehmer | anlegen | auszahlung) — nicht über die Speichern-Leiste.
// Teilnehmer: auch gelöschte Konten mit noch offener Provision (geloescht: true); Anzeigename änderbar; „Auszahlung anlegen“ für
// gesperrte Teilnehmer, gelöschte Konten oder ein beendetes Programm (Teilbetrag möglich).
// Zwei Stufen: Wer mitmacht, bekommt Provision auf eigene Galerie-Entwürfe. Persönlichen Link und Code (mit Rabatt für Bestellende nach
// Wahl) bekommen nur Personen, die der Inhaber freischaltet — Karte „Person freischalten“ (Suche über die Kundenkonten), „Freischalten …“
// bzw. „Ändern …“ je Teilnehmer und in Admin → Kunden (admin.js → empfPartnerOeffnen) öffnen den Dialog #dlg-partner (admin.html):
// Code, Anzeigename, Provision, Rabatt, „mit Aktion kombinierbar“, Mail → danach Ergebnis mit Link/Code zum Kopieren und Mailstatus.
// Routen: POST …/freischalten | teilnehmer (Ändern) | freischaltung-ende | partner-mail; Schalter „Empfehlungslink für alle“ in den Einstellungen.
// Rollen (admin.js istInhaber, der Server prüft selbst): Einstellungen, eigene Sätze, Sperren, Freischaltungen, Auszahlungen und CSV nur
// der Inhaber — die Rolle „admin“ sieht den Bereich zum Nachschauen (IBAN/PayPal nur maskiert) und darf Anzeigenamen ändern (Moderation
// wie in der Galerie).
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
let EMPF_ENDE_FRAGE = '';  // Teilnehmer (userId), bei dem die Rückfrage „Freischaltung beenden?“ in der Zeile steht
let EMPF_SUCHE = '';       // Suchtext der Karte „Person freischalten“
let EMPF_SUCHE_FRISCH = false;   // Kundenliste für die Suche einmal frisch geladen (USERS stammt sonst vom Anmelden)
let EMPF_DLG = null;       // offener Dialog #dlg-partner: { userId, modus: 'frei'|'aendern', code (bisher), mailVon } 
let EMPF_FUER = '';       // für wen EMPF geladen ist (Benutzer-ID|Rolle) — meldet sich im selben Tab jemand anderes an, wird neu geladen
let EMPF_GEN = 0;         // zählt beim Vergessen hoch: eine noch laufende Antwort für den vorigen Benutzer wird dann verworfen
const EMPF_ART = { guthaben: 'Guthaben-Code', ueberweisung: 'Überweisung', paypal: 'PayPal' };
const EMPF_AUS_STATUS = { offen: 'angefordert', ausgezahlt: 'ausgezahlt', abgelehnt: 'abgelehnt' };
const EMPF_PROV_STATUS = { vorgemerkt: 'vorgemerkt', wartet: 'Haltefrist', auszahlbar: 'auszahlbar', entfaellt: 'entfällt' };
const empfPct = (v) => `${(Number(v) || 0).toLocaleString('de-DE', { maximumFractionDigits: 2 })} %`;
/** Standardsätze kurz: „10 % für beides“ bei gleichem Satz, sonst „10 % Link/Code, 15 % Galerie“ (wie Konto und /mitmachen) */
const empfStandard = (e) => (Math.round((Number(e.prozent) || 0) * 100) === Math.round((Number(e.prozentGalerie) || 0) * 100)
  ? `${empfPct(e.prozent)} für beides` : `${empfPct(e.prozent)} Link/Code, ${empfPct(e.prozentGalerie)} Galerie`);
// Code lesbar wie lib/empfehlung.js codeLesbar: Zufallscode „7DY-6VTW“ (7 Zeichen aus dem Zufalls-Alphabet), eigene Codes wie „MIA10“ unverändert
const empfCode = (c, eigen = false) => { const s = String(c || ''); return !eigen && /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{7}$/.test(s) ? `${s.slice(0, 3)}-${s.slice(3)}` : s; };
/** Code in Normalform (Groß-/Kleinschreibung, Leerzeichen und Bindestriche zählen nicht) — nur für den Vergleich im Dialog */
const empfCodeNorm = (c) => String(c || '').toUpperCase().replace(/[\s-]+/g, '');
const empfHeute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
const empfKonto = (id) => (EMPF?.teilnehmer || []).find((t) => t.userId === id && !t.geloescht) || (typeof USERS !== 'undefined' ? USERS.find((u) => u.id === id) : null) || null;

const empfWer = () => (typeof ICH !== 'undefined' && ICH ? `${ICH.id}|${ICH.rolle}` : '');
/** Stand vergessen (abgemeldet, anderer Benutzer): volle Bankdaten und Inhaber-Knöpfe bleiben nicht für den Nächsten im Tab stehen */
function empfVergessen() {
  EMPF = null; EMPF_ERR = ''; EMPF_FUER = ''; EMPF_LAEDT = null; EMPF_GEN++;
  EMPF_AUS_FORM = ''; EMPF_ALIAS_FORM = ''; EMPF_ANLEGEN_FORM = ''; EMPF_ENDE_FRAGE = ''; EMPF_SUCHE = ''; EMPF_SUCHE_FRISCH = false; EMPF_DLG = null;
  $('#dlg-partner')?.close?.();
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
    <p class="muted" style="margin:6px 0 12px">Aus: keine Empfehlungslinks und -codes, keine neue Teilnahme, keine neuen Provisionen. Gespeicherte Teilnahmen, Freischaltungen, Provisionen und Auszahlungen bleiben – wer schon Provision hat, sieht sie im Konto weiter und kann sie sich auszahlen lassen.</p>
    <label class="inline"><span class="switch"><input type="checkbox" id="empf-link-alle" ${e.linkFuerAlle ? 'checked' : ''}${zu}><span></span></span> Empfehlungslink für alle Teilnehmer</label>
    <p class="muted" style="margin:6px 0 12px">An: jede Teilnahme bekommt einen persönlichen Link (ohne Rabatt für Bestellende). Aus: Link und Code nur für Personen, die du freischaltest – alle anderen bekommen Provision auf ihre Galerie-Entwürfe. Ausschalten nimmt den übrigen ihren Link – sag ihnen vorher per Mail Bescheid (/mitmachen § 10).</p>
    <div class="grid">
      <label>Provision Link/Code (%)<input type="number" id="empf-prozent" min="0" max="50" step="0.5" value="${esc(e.prozent)}"${zu}></label>
      <label>Provision Galerie-Entwürfe (%)<input type="number" id="empf-prozent-galerie" min="0" max="50" step="0.5" value="${esc(e.prozentGalerie)}"${zu}></label>
      <label>Haltefrist ab Versand (Tage)<input type="number" id="empf-halte" min="0" max="365" step="1" value="${esc(e.halteTage)}"${zu}></label>
      <label>Auszahlung ab (€)<input type="number" id="empf-mindest" min="0" max="1000" step="0.01" value="${esc(e.mindestAuszahlung)}"${zu}></label>
    </div>
    <p class="muted" style="margin-top:10px">Grundlage je Position: Preis nach Aktion und Mengenrabatt, abzüglich anteiligem Rabatt-Gutschein (auch dem Rabatt eines Partner-Codes), ohne Versand, vor Guthaben${DATA?.settings?.company?.kleinunternehmer === false ? ', netto' : ''}. Satz, Grundlage und Haltefrist stehen ab dem Abschluss der Bestellung fest – eine Änderung hier gilt nur für neue Bestellungen. Eigene Sätze je Teilnehmer unten.</p>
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
/** Status-Badges einer Teilnahme (Freischaltung, Link, Zustimmung, Mail) */
function empfStatusHTML(t, e) {
  if (t.geloescht) return `<span class="badge wr-nicht">Konto gelöscht</span>${t.gesperrt ? `<br><span class="badge wr-nicht" title="Vor dem Löschen gesperrt – vor einer Auszahlung prüfen, welche Provision auf dem Verstoß beruht">gesperrt${t.gesperrtAt ? ` seit ${fmtDate(t.gesperrtAt)}` : ''}</span>` : ''}`;
  const b = [];
  b.push(t.gesperrt ? '<span class="badge wr-nicht">gesperrt</span>' : t.aktiv ? '<span class="badge wr-erledigt">aktiv</span>' : `<span class="badge">beendet${t.beendetAt ? ` ${fmtDate(t.beendetAt)}` : ''}</span>`);
  if (t.partner) b.push(t.partner.bestand ? '<span class="badge ga-frei" title="Hatte schon vor dem 01.12.2026 einen aktiven Link – übernommen mit 0 % Rabatt">freigeschaltet (Link von vor dem 01.12.2026)</span>' : '<span class="badge ga-frei">freigeschaltet</span>');
  else if (t.aktiv && !t.gesperrt) b.push(e.linkFuerAlle ? '<span class="badge">Link für alle</span>' : '<span class="badge">nur Galerie</span>');
  if (t.aktiv && !t.gesperrt && !t.zustimmungAt) b.push('<span class="badge bn-offen" title="Link und Code gelten schon; Bestellende sehen bis zur Zustimmung statt des Anzeigenamens nur den Code; auszahlen erst nach der Zustimmung im Konto">Zustimmung offen</span>');
  if (t.partner && !t.partner.mailAt) b.push('<span class="badge bn-offen" title="Link und Code gibst du selbst weiter oder schickst sie über „✉️ Mail senden“">✉️ Mail noch nicht verschickt</span>');
  if (!t.partner && t.partnerBeendet?.at) b.push(`<span class="badge bn-aus">Freischaltung beendet am ${fmtDate(t.partnerBeendet.at)}${t.partnerBeendet.von === 'selbst' ? ' (selbst)' : ''}</span>`);
  if (t.partner && !t.linkGueltig && !t.gesperrt && t.aktiv) b.push(`<span class="badge bn-aus" title="${e.aktiv ? 'E-Mail-Adresse nicht bestätigt' : 'Programm ist aus'}">Link gilt gerade nicht</span>`);
  return b.join('<br>');
}
/** Code und Link einer Teilnahme mit „Link kopieren“ / „Code kopieren“ (nur, solange der Link gilt bzw. die Person freigeschaltet ist) */
function empfCodeLinkHTML(t) {
  const code = `<code>${esc(t.codeAnzeige || empfCode(t.code, t.codeEigen))}</code>`;
  if (t.geloescht) return code;
  const titel = t.link ? '' : ' title="Interne Kennung – gilt nicht als Link oder Code"';
  const kopie = t.link ? `<div class="row" style="gap:6px;margin-top:4px"><button class="mini ghost" data-copy="${esc(t.link)}">Link kopieren</button><button class="mini ghost" data-copy="${esc(t.codeAnzeige || t.code)}">Code kopieren</button></div>` : '';
  return `<span${titel}>${code}</span>${t.link ? '' : ' <small class="muted">(Kennung)</small>'}${t.beigetretenAt ? `<br><small class="muted">seit ${fmtDate(t.beigetretenAt)}</small>` : ''}${kopie}`;
}
function empfTeilnehmerHTML(liste, e) {
  if (!liste.length) return '<div class="card"><h2>👥 Teilnehmer</h2><p class="empty">Noch niemand macht mit.</p></div>';
  const offeneAz = new Set((EMPF?.auszahlungen || []).filter((a) => a.status === 'offen').map((a) => a.userId));
  const zeile = (t) => {
    const s = t.summen || {};
    const id = esc(t.userId);
    const konto = t.geloescht ? '<span class="muted">Konto gelöscht</span><br><small class="muted">Provisionen bleiben bis zur Auszahlung</small>'
      : `${esc(t.name)}<br><small class="muted">${esc(t.email)}${t.emailVerified ? ' ✓' : ' (unbestätigt)'}</small>`;
    const alias = t.geloescht ? ''
      : EMPF_ALIAS_FORM === t.userId
        ? `<div class="row" style="gap:6px;flex-wrap:nowrap;margin-top:4px"><input type="text" id="empf-alias-neu" maxlength="30" style="width:150px" value="${esc(t.alias)}" aria-label="Neuer Anzeigename"><button class="mini" onclick="empfAlias('${id}')">OK</button><button class="mini ghost" onclick="empfAliasForm('')">✕</button></div>`
        : `<br><small>„${esc(t.alias)}“ <button class="link" style="font-size:inherit" title="Anzeigenamen ändern (z. B. unpassender Name)" onclick="empfAliasForm('${id}')">ändern</button></small>`;
    // Rabatt für Bestellende (nur Freischaltung) und Provisionssatz (eigener Satz, sonst Standard) — eigener Satz direkt änderbar (Inhaber)
    const rabatt = t.partner ? `<small>Rabatt <b>${esc(empfPct(t.partner.rabatt))}</b>${t.partner.rabatt > 0 ? ` · ${t.partner.mitAktion ? 'mit Aktion kombinierbar' : 'nicht mit Aktion'}` : ' (nur Zuordnung)'}</small><br>` : '';
    const satz = t.geloescht ? '<span class="muted">—</span>'
      : !empfInhaber() ? `${rabatt}<small>Satz ${t.prozent === null || t.prozent === undefined ? 'Standard' : esc(empfPct(t.prozent))}</small>`
      : `${rabatt}<div class="row" style="gap:6px;flex-wrap:nowrap"><input type="number" min="0" max="50" step="0.5" style="width:76px" data-empf-satz="${id}" value="${t.prozent ?? ''}" placeholder="${esc(e.prozent)}" title="Eigener Satz für Link/Code und Galerie – leer = Standard (${esc(empfStandard(e))})" aria-label="Eigener Satz in Prozent"><button class="mini ghost" onclick="empfSatz('${id}')">OK</button></div>`;
    const kannFrei = !t.geloescht && !t.gesperrt && !t.partner;
    const knoepfe = !empfInhaber() || t.geloescht ? [] : [
      t.partner && t.aktiv ? `<button class="mini" onclick="empfPartnerOeffnen('${id}')">Ändern …</button>` : '',
      kannFrei ? `<button class="mini" onclick="empfPartnerOeffnen('${id}')"${t.emailVerified ? '' : ' disabled title="E-Mail-Adresse nicht bestätigt – freischalten erst danach"'}>🤝 Freischalten …</button>` : '',
      t.partner && t.aktiv && !t.gesperrt && e.aktiv ? `<button class="mini ghost" onclick="empfPartnerMail('${id}')" title="Mail mit Link, Code und Bedingungen (noch einmal) an die Person">✉️ Mail senden</button>` : '',
      t.partner && EMPF_ENDE_FRAGE !== t.userId ? `<button class="mini ghost" onclick="empfEndeFrage('${id}')">Freischaltung beenden</button>` : '',
      `<button class="mini ${t.gesperrt ? '' : 'danger'}" onclick="empfSperre('${id}',${t.gesperrt ? 'false' : 'true'})">${t.gesperrt ? 'Entsperren' : 'Sperren'}</button>`,
    ];
    if (empfInhaber() && s.verfuegbar > 0 && !offeneAz.has(t.userId) && EMPF_ANLEGEN_FORM !== t.userId) {
      knoepfe.push(`<button class="mini ghost" onclick="empfAnlegenForm('${id}')" title="Offene Auszahlung für diesen Teilnehmer anlegen (z. B. gesperrt, Konto gelöscht, Programm beendet)">💶 Auszahlung …</button>`);
    }
    const kn = knoepfe.filter(Boolean).join(' ');
    let html = `<tr><td data-l="Konto">${konto}${alias}</td>
      <td data-l="Code &amp; Link">${empfCodeLinkHTML(t)}</td>
      <td data-l="Status">${empfStatusHTML(t, e)}</td>
      <td data-l="Rabatt / Satz">${satz}</td>
      <td class="num" data-l="Bestellungen">${s.bestellungen || 0}</td>
      <td class="num" data-l="Provisionen"><small>vorgemerkt ${money(s.vorgemerkt)}<br>Haltefrist ${money(s.wartet)}<br><b>auszahlbar ${money(s.verfuegbar)}</b><br>ausgezahlt ${money(s.ausgezahlt)}${s.angefordert ? `<br>angefordert ${money(s.angefordert)}` : ''}${s.entfaellt ? `<br>entfallen ${money(s.entfaellt)}` : ''}</small></td>
      <td class="empf-aktion">${kn ? `<div class="row" style="gap:6px">${kn}</div>` : ''}</td></tr>`;
    if (EMPF_ENDE_FRAGE === t.userId && t.partner && empfInhaber()) {
      // Bescheid sagen (/mitmachen § 9; beim Bestand § 10 vorher) — Mail „Dein Empfehlungslink gilt nicht mehr“ als Vorgabe, wenn der Versand an ist
      const mailAn = !!DATA?.settings?.mail?.enabled;
      html += `<tr class="empf-frage"><td colspan="7"><div class="hint"><b>Freischaltung von ${esc(t.name || t.alias)} beenden?</b> Link und Code ${esc(t.codeAnzeige || t.code)} gelten dann sofort nicht mehr – auch für Bestellungen, die gerade in der Kasse sind. Galerie-Provisionen und schon verdiente Provisionen bleiben. Sag der Person Bescheid (/mitmachen § 9).${t.partner.bestand ? ' <b>Dieser Link stammt von vor dem 01.12.2026 – sag der Person bitte vorher per Mail Bescheid (/mitmachen § 10).</b>' : ''}
        <label class="inline" style="margin-top:8px"><input type="checkbox" id="empf-ende-mail"${mailAn ? ' checked' : ' disabled'}> Mail an die Person senden${mailAn ? '' : ' <small class="muted">(E-Mail-Versand ist aus – sag ihr selbst Bescheid)</small>'}</label>
        <div class="row" style="margin-top:8px"><button class="mini danger" onclick="empfEnde('${id}')">Ja, beenden</button><button class="mini ghost" onclick="empfEndeFrage('')">Nein</button></div></div></td></tr>`;
    }
    if (EMPF_ANLEGEN_FORM === t.userId && empfInhaber()) {
      html += `<tr><td colspan="7"><div class="row" style="gap:8px;align-items:center">
          <label class="inline">Betrag (€) <input type="number" id="empf-anl-betrag" min="0.01" max="${esc(s.verfuegbar)}" step="0.01" style="width:100px" value="${esc(s.verfuegbar)}"></label>
          <select id="empf-anl-art" aria-label="Art der Auszahlung">${t.geloescht ? '' : '<option value="guthaben">Guthaben-Code</option>'}<option value="ueberweisung">Überweisung</option><option value="paypal">PayPal</option></select>
          <input type="text" id="empf-anl-notiz" placeholder="Notiz (optional, z. B. Grund für einen Teilbetrag)" maxlength="300" style="flex:1;min-width:160px">
          <button class="mini acc" onclick="empfAnlegen('${id}')">Anlegen</button><button class="mini ghost" onclick="empfAnlegenForm('')">Abbrechen</button></div>
        <p class="muted" style="margin:6px 0 0">Legt eine offene Auszahlung über höchstens ${money(s.verfuegbar)} an; erledigt wird sie oben unter „Auszahlungen“ wie eine Anforderung (Guthaben-Code, „Ausgezahlt …“). IBAN bzw. PayPal-Adresse kennt der Shop dann nur aus der Nachricht des Teilnehmers.${!t.geloescht && !t.zustimmungAt ? ' <b>Die Person hat den Teilnahmebedingungen noch nicht zugestimmt</b> (Konto → „Empfehlen &amp; verdienen“) – am besten erst danach auszahlen.' : ''}</p></td></tr>`;
    }
    return html;
  };
  return `<div class="card"><h2>👥 Teilnehmer <small class="muted">${liste.length}</small></h2>
    <div class="tbl-wrap"><table class="tight cards"><thead><tr><th>Konto</th><th>Code &amp; Link</th><th>Status</th><th>Rabatt / Satz %</th><th class="num">Bestellungen</th><th class="num">Provisionen</th><th></th></tr></thead>
    <tbody>${liste.map(zeile).join('')}</tbody></table></div>
    <p class="muted" style="margin-top:8px">${empfInhaber()
    ? 'Eigener Satz gilt für Link/Code und Galerie (leer = Standard). „Freischalten …“ gibt einen persönlichen Link und Code (gilt sofort, Mail auf Wunsch); „nur Galerie“: Provision nur auf eigene Galerie-Entwürfe, kein Link. Gesperrte Teilnehmer bekommen keine neuen Provisionen und können keine Auszahlung selbst anfordern; Link und Code gelten nicht – Provisionen, die nicht auf dem Verstoß beruhen, zahlst du über „💶 Auszahlung …“ aus (Teilbetrag möglich). „Konto gelöscht“: Provisionen bleiben an der Bestellung; auszahlen auf Nachricht hin (Nachweis: Code bzw. Kennung).'
    : 'Freischaltungen, eigene Sätze, Sperren und Auszahlungen legt der Inhaber fest; einen unpassenden Anzeigenamen kannst du über „ändern“ ersetzen. „Konto gelöscht“: Provisionen bleiben an der Bestellung, ausgezahlt wird auf Nachricht hin (Nachweis: Code bzw. Kennung).'}</p></div>`;
}
/**
 * Karte „🤝 Person freischalten“: Suche über die Kundenkonten (Name/E-Mail, ab 2 Zeichen, höchstens 8 Treffer) → „Freischalten …“
 * (unbestätigte E-Mail-Adresse: gesperrt mit Grund) bzw. „Ändern …“ bei schon Freigeschalteten. Nur Inhaber.
 */
function empfFreischaltenHTML() {
  if (!empfInhaber()) return '<div class="card"><h2>🤝 Person freischalten</h2><p class="muted">🔒 Freischalten kann nur der Inhaber.</p></div>';
  return `<div class="card"><h2>🤝 Person freischalten</h2>
    <p class="muted" style="margin:0 0 10px">Persönlicher Link und Code (z. B. MIA10) für ausgewählte Kundenkonten – mit Rabatt für Bestellende nach deiner Wahl. Schalte nur nach Absprache mit der Person frei. Link und Code gelten sofort; die Person stimmt den Teilnahmebedingungen im Konto zu, bevor du ihr etwas auszahlst – bis dahin sehen Bestellende statt ihres Anzeigenamens nur den Code.</p>
    <input type="search" id="empf-suche" placeholder="Kundenkonto suchen: Name oder E-Mail" value="${esc(EMPF_SUCHE)}" autocomplete="off" aria-label="Kundenkonto suchen" style="width:100%;max-width:420px">
    <div id="empf-treffer">${empfTrefferHTML()}</div></div>`;
}
function empfTrefferHTML() {
  const q = EMPF_SUCHE.trim().toLowerCase();
  if (q.length < 2) return '';
  const liste = (typeof USERS !== 'undefined' ? USERS : []).filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q)).slice(0, 8);
  if (!liste.length) return '<p class="empty" style="margin-top:8px">Kein Kundenkonto gefunden.</p>';
  return `<div class="empf-treffer">${liste.map((u) => {
    // Stand der Teilnahme aus der Übersicht (nach jedem Freischalten, Beenden, Sperren frisch) — sonst aus der Kundenliste
    const t = (EMPF?.teilnehmer || []).find((x) => x.userId === u.id && !x.geloescht) || null;
    const em = t ? { aktiv: t.aktiv, gesperrt: t.gesperrt, partner: t.aktiv && !!t.partner } : u.empfehlung || null;
    const id = esc(u.id);
    const bestaetigt = t ? !!t.emailVerified : !!u.emailVerifiedAt;
    // gesperrt zuerst: eine gesperrte Freischaltung gilt nicht (Link und Code ungültig, bis du entsperrst)
    const st = em?.gesperrt ? `<span class="badge wr-nicht">gesperrt</span>${em.partner ? ' <span class="badge bn-aus" title="Link und Code gelten während der Sperre nicht">freigeschaltet (ruht)</span>' : ''}`
      : em?.partner ? '<span class="badge ga-frei">freigeschaltet</span>' : em?.aktiv ? '<span class="badge">nimmt teil</span>' : em ? '<span class="badge bn-aus">Teilnahme beendet</span>' : '';
    const knopf = em?.gesperrt ? '<small class="muted">erst entsperren</small>'
      : em?.partner ? `<button class="mini" onclick="empfPartnerOeffnen('${id}')">Ändern …</button>`
        : `<button class="mini" onclick="empfPartnerOeffnen('${id}')"${bestaetigt ? '' : ' disabled title="E-Mail-Adresse nicht bestätigt – freischalten erst danach"'}>🤝 Freischalten …</button>`;
    return `<div class="empf-treffer-zeile"><span><b>${esc(u.name)}</b> <small class="muted">${esc(u.email)}</small> ${bestaetigt ? '<small class="empf-ok">✓ bestätigt</small>' : '<small class="muted">E-Mail nicht bestätigt</small>'} ${st}</span>${knopf}</div>`;
  }).join('')}</div>`;
}
async function empfSucheLaden() {
  if (EMPF_SUCHE_FRISCH) return;
  EMPF_SUCHE_FRISCH = true;
  try { const r = await api('/api/admin/users'); if (Array.isArray(r.users)) USERS = r.users; } catch { /* bleibt beim bekannten Stand */ }
  const box = $('#empf-treffer');
  if (box) box.innerHTML = empfTrefferHTML();
}
function empfZeigen() {
  const box = $('#empf-admin');
  const offen = (EMPF?.auszahlungen || []).filter((a) => a.status === 'offen').length;
  const cnt = $('#nav-cnt-empfehlung');
  if (cnt) cnt.textContent = offen || '';
  if (!box) return;
  if (!EMPF) { box.innerHTML = `<p class="empty">${EMPF_ERR ? `❌ ${esc(EMPF_ERR)}` : 'Lade …'}</p>`; return; }
  // Suchfeld der Karte „Person freischalten“: Fokus und Cursor bleiben beim Neuzeichnen erhalten
  const suche = document.activeElement?.id === 'empf-suche' ? document.activeElement.selectionStart : null;
  box.innerHTML = empfEinstellungenHTML(EMPF.einstellungen) + empfAuszahlungenHTML(EMPF.auszahlungen || []) + empfFreischaltenHTML() + empfTeilnehmerHTML(EMPF.teilnehmer || [], EMPF.einstellungen);
  if (suche !== null) { const f = $('#empf-suche'); f?.focus(); f?.setSelectionRange?.(suche, suche); }
}

async function empfEinstellungenSpeichern() {
  const zahl = (id) => { const v = $(id).value.trim(); return v === '' ? NaN : Number(v); };
  const einstellungen = { aktiv: $('#empf-aktiv').checked, prozent: zahl('#empf-prozent'), prozentGalerie: zahl('#empf-prozent-galerie'), halteTage: zahl('#empf-halte'), mindestAuszahlung: zahl('#empf-mindest'),
    ...($('#empf-link-alle') ? { linkFuerAlle: $('#empf-link-alle').checked } : {}) };
  if (Object.values(einstellungen).some((v) => typeof v === 'number' && !Number.isFinite(v))) return toast('Bitte alle Zahlen ausfüllen – gespeichert wurde nichts.', 'err', 5000);
  const r = await api('/api/admin/empfehlung/einstellungen', { method: 'POST', body: JSON.stringify({ baseRev: DATA?.settings?.rev, einstellungen }) });
  if (r.ok) {
    // gemeinsamer Stand der Einstellungen (rev) — sonst meldete die Speichern-Leiste der übrigen Bereiche „Inzwischen geändert“
    if (DATA?.settings) { DATA.settings.rev = r.rev; DATA.settings.empfehlung = r.einstellungen; }
    if (EMPF) { EMPF.einstellungen = r.einstellungen; EMPF.rev = r.rev; }
    empfZeigen();
    toast(r.einstellungen.aktiv ? 'Empfehlungsprogramm gespeichert – läuft im Shop' : 'Gespeichert – das Empfehlungsprogramm ist aus', 'ok');
    if (r.hinweis) toast(`ℹ️ ${r.hinweis}`, 'info', 9000);   // „Link für alle“ aus: Betroffene vorher per Mail informieren (§ 10)
    empfLaden(true);   // Teilnehmer-Status („Link für alle“, „nur Galerie“) neu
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
  if (empfUebernehmen(r, gesperrt ? 'Teilnehmer gesperrt – sein Link gilt nicht mehr' : 'Teilnehmer entsperrt')) empfKundenAuffrischen();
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

// ---------------------------------------------------------------------------
// Freischalten / Freischaltung ändern (Dialog #dlg-partner in admin.html) — auch aus Admin → Kunden (admin.js, data-empf-frei)
// ---------------------------------------------------------------------------
const EMPF_MAIL_OK = ['gesendet', 'eingereiht', 'wartet', 'queued'];
const EMPF_PA_FELD = { code: 'dlg-pa-code', alias: 'dlg-pa-alias', prozent: 'dlg-pa-prozent', rabatt: 'dlg-pa-rabatt', mitAktion: 'dlg-pa-aktion', mail: 'dlg-pa-mail' };
/** Dialog öffnen: Teilnehmer aus der Übersicht bzw. Kundenkonto ohne Teilnahme (USERS) — „Freischalten“ oder bei Freigeschalteten „Ändern“ */
async function empfPartnerOeffnen(userId) {
  if (!empfInhaber()) return toast('🔒 Freischalten kann nur der Inhaber.', 'err');
  const dlg = $('#dlg-partner');
  if (!dlg) return toast('Bitte die Seite neu laden – der Dialog fehlt noch.', 'err', 6000);
  if (!EMPF) await empfLaden(true);
  const t = (EMPF?.teilnehmer || []).find((x) => x.userId === userId && !x.geloescht) || null;
  const u = (typeof USERS !== 'undefined' ? USERS : []).find((x) => x.id === userId) || null;
  if (!t && !u) return toast('Kundenkonto unbekannt – bitte neu laden.', 'err');
  const e = EMPF?.einstellungen || DATA?.settings?.empfehlung || {};
  const name = t?.name || u?.name || '', email = t?.email || u?.email || '';
  const bestaetigt = t ? !!t.emailVerified : !!u?.emailVerifiedAt;
  const aendern = !!(t?.partner && t.aktiv);
  EMPF_DLG = { userId, modus: aendern ? 'aendern' : 'frei', code: t?.code || '', alias: t?.alias || '', name, email, mailAuto: false };
  $('#dlg-pa-titel').textContent = aendern ? `Freischaltung ändern: ${name}` : `Freischalten: ${name}`;
  // Konto-Zeile: E-Mail (bestätigt?), Teilnahme, Zustimmung
  const teil = !t ? 'noch keine Teilnahme – die Freischaltung legt sie an (Zustimmung zu den Bedingungen offen)'
    : t.aktiv ? `nimmt teil seit ${fmtDate(t.beigetretenAt)}${t.partner ? ` · freigeschaltet seit ${fmtDate(t.partner.seit)}${t.partner.von ? ` von ${t.partner.von}` : ''}` : ''}`
      : `Teilnahme beendet${t.beendetAt ? ` am ${fmtDate(t.beendetAt)}` : ''}`;
  const zu = !t ? '' : t.zustimmungAt ? ` · Bedingungen zugestimmt am ${fmtDate(t.zustimmungAt)}` : ' · Zustimmung zu den Bedingungen offen';
  $('#dlg-pa-konto').textContent = `${email} ${bestaetigt ? '✓ bestätigt' : '(E-Mail nicht bestätigt)'} · ${teil}${zu}`;
  // Warnungen: unbestätigt, gesperrt, Wiederaufnahme nach eigenem Ende, frühere Freischaltung, Programm aus
  const warn = [];
  if (!bestaetigt) warn.push('Die E-Mail-Adresse dieses Kontos ist noch nicht bestätigt – freischalten geht erst danach (Bestätigungslink in der Willkommensmail bzw. „Link erneut senden“ im Konto).');
  if (t?.gesperrt) warn.push('Die Teilnahme ist gesperrt – bitte erst entsperren.');
  if (t && !t.aktiv && !t.gesperrt) {
    warn.push(t.partnerBeendet?.von === 'selbst' || !t.partnerBeendet
      ? `Die Person hat ihre Teilnahme${t.beendetAt ? ` am ${fmtDate(t.beendetAt)}` : ''} selbst beendet – frag sie bitte vorher, ob sie wieder dabei sein möchte. Sie bekommt einen neuen Code und stimmt den Bedingungen neu zu.`
      : 'Die Teilnahme ist beendet – sie lebt mit einem neuen Code wieder auf; den Bedingungen stimmt die Person neu zu.');
  }
  if (!aendern && t?.partnerBeendet?.at && t.aktiv) warn.push(`Eine frühere Freischaltung wurde am ${fmtDate(t.partnerBeendet.at)} ${t.partnerBeendet.von === 'selbst' ? 'von der Person selbst' : `beendet${t.partnerBeendet.von ? ` (von ${t.partnerBeendet.von})` : ''}`}.`);
  if (!e.aktiv) warn.push('Das Programm ist gerade aus – Link und Code gelten erst, wenn du es einschaltest; eine Mail geht dann nicht hinaus (später über „✉️ Mail senden“).');
  const w = $('#dlg-pa-warn');
  w.hidden = !warn.length;
  w.innerHTML = warn.map((x) => `<p style="margin:2px 0">${esc(x)}</p>`).join('');
  // Felder
  const code = $('#dlg-pa-code');
  code.value = aendern ? (t.codeAnzeige || t.code) : '';
  code.placeholder = aendern ? '' : t?.aktiv ? `leer = bisheriger Code ${t.codeAnzeige || empfCode(t.code)} bleibt` : t ? 'leer = neuer zufälliger Code' : 'leer = zufällig';
  $('#dlg-pa-alias').value = t?.alias || String(u?.name || name).trim().split(/\s+/)[0].slice(0, 30);
  const pz = $('#dlg-pa-prozent');
  pz.value = t?.prozent ?? '';
  pz.placeholder = String(e.prozent ?? '');
  $('#dlg-pa-prozent-hint').textContent = `Leer = Standard. Gilt für Link/Code und Galerie-Entwürfe (Standard ${empfStandard(e)}).`;
  $('#dlg-pa-rabatt').value = aendern ? String(t.partner.rabatt ?? 0) : '0';
  $('#dlg-pa-aktion').checked = aendern ? t.partner.mitAktion === true : false;
  $('#dlg-pa-mail').checked = !aendern;
  const mailAus = !DATA?.settings?.mail?.enabled;
  $('#dlg-pa-mail-hint').textContent = mailAus ? 'E-Mail-Versand ist aus – Link und Code gibst du nach dem Speichern selbst weiter (sie stehen dann hier zum Kopieren).'
    : aendern ? 'Beim Ändern des Codes setzt sich der Haken von selbst – die Person braucht den neuen Code.'
      : 'Mit Link, Code, Rabatt, Sätzen und dem Hinweis, im Konto den Teilnahmebedingungen zuzustimmen.';
  empfPaAktionSperre();
  for (const id of Object.values(EMPF_PA_FELD)) $(`#${id}`)?.classList.remove('feld-fehler');
  $('#dlg-pa-err').textContent = '';
  $('#dlg-pa-form').hidden = false;
  $('#dlg-pa-ergebnis').hidden = true;
  $('#dlg-pa-ergebnis').innerHTML = '';
  $('#dlg-pa-abbr').hidden = false;
  const ok = $('#dlg-pa-ok');
  ok.textContent = aendern ? 'Speichern' : 'Freischalten';
  ok.disabled = !bestaetigt || !!t?.gesperrt;
  ok.onclick = () => empfPartnerSpeichern();
  if (!dlg.open) dlg.showModal();
  (aendern ? $('#dlg-pa-rabatt') : code).focus();
}
/** „mit Aktion kombinierbar“ nur bei einem Rabatt über 0 */
function empfPaAktionSperre() {
  const r = Number(String($('#dlg-pa-rabatt')?.value || '0').replace(',', '.'));
  const cb = $('#dlg-pa-aktion');
  if (!cb) return;
  cb.disabled = !(r > 0);
  if (cb.disabled) cb.checked = false;
  $('#dlg-pa-aktion-hint').textContent = cb.disabled ? 'Nur mit Rabatt: ohne Rabatt ordnet der Code die Bestellung nur zu.'
    : 'Aus: Spart eine laufende Aktion in der Bestellung etwas, entfällt der Rabatt (die Zuordnung bleibt).';
}
async function empfPartnerSpeichern() {
  const d = EMPF_DLG;
  if (!d) return;
  const btn = $('#dlg-pa-ok');
  for (const id of Object.values(EMPF_PA_FELD)) $(`#${id}`)?.classList.remove('feld-fehler');
  $('#dlg-pa-err').textContent = '';
  const zahl = (id) => { const v = String($(id).value || '').trim().replace(',', '.'); return v === '' ? '' : Number(v); };
  const codeRoh = $('#dlg-pa-code').value.trim();
  const alias = $('#dlg-pa-alias').value.trim();
  const body = { userId: d.userId, prozent: zahl('#dlg-pa-prozent'), rabatt: zahl('#dlg-pa-rabatt'), mitAktion: $('#dlg-pa-aktion').checked, mail: $('#dlg-pa-mail').checked };
  if (body.rabatt === '') body.rabatt = 0;
  for (const k of ['prozent', 'rabatt']) if (typeof body[k] === 'number' && !Number.isFinite(body[k])) return empfPaFehler({ feld: k, error: 'Bitte eine Zahl eintragen.' });
  let pfad;
  if (d.modus === 'aendern') {
    pfad = '/api/admin/empfehlung/teilnehmer';
    if (body.prozent === '') body.prozent = null;
    // nur einen geänderten Code schicken (sonst würde ein Zufallscode als „eigener“ gespeichert)
    if (codeRoh && empfCodeNorm(codeRoh) !== d.code) body.code = codeRoh;
    else if (!codeRoh) return empfPaFehler({ feld: 'code', error: 'Bitte einen Code angeben – leer lassen geht nur beim Freischalten.' });
    if (alias && alias !== d.alias) body.alias = alias;
  } else {
    pfad = '/api/admin/empfehlung/freischalten';
    if (codeRoh) body.code = codeRoh;
    if (alias) body.alias = alias;
  }
  btn.disabled = true;
  let r;
  try { r = await api(pfad, { method: 'POST', body: JSON.stringify(body) }); } finally { btn.disabled = false; }
  if (!r.ok) return empfPaFehler(r);
  if (r.teilnehmer) { EMPF = r; EMPF_ERR = ''; EMPF_FUER = empfWer(); }
  empfZeigen();
  empfKundenAuffrischen();
  empfPaErgebnis(r, d);
}
/**
 * Nach Freischalten, Ändern, Beenden, Sperren: Kundenliste neu laden (Badge „🤝 Partner“ in Admin → Kunden) und die Treffer der Karte
 * „Person freischalten“ neu zeichnen (ihr Stand kommt aus EMPF, der schon frisch ist — nach dem Laden auch neue Konten)
 */
function empfKundenAuffrischen() {
  const treffer = () => { const box = $('#empf-treffer'); if (box) box.innerHTML = empfTrefferHTML(); };
  treffer();
  api('/api/admin/users').then((x) => {
    if (!Array.isArray(x?.users)) return;
    USERS = x.users;
    if (typeof PANE !== 'undefined' && PANE === 'customers' && typeof renderCustomers === 'function') renderCustomers();
    treffer();
  }).catch(() => {});
}
function empfPaFehler(r) {
  const id = EMPF_PA_FELD[r.feld];
  const f = id ? $(`#${id}`) : null;
  if (f) { f.classList.add('feld-fehler'); f.focus(); }
  $('#dlg-pa-err').textContent = r.error || 'Speichern fehlgeschlagen';
}
/** Ergebnis im Dialog: Link und Code zum Kopieren, Mailstatus, Hinweis (Programm aus) */
function empfPaErgebnis(r, d) {
  const t = (EMPF?.teilnehmer || []).find((x) => x.userId === d.userId && !x.geloescht) || null;
  const p = r.partner || (t ? { code: t.code, codeAnzeige: t.codeAnzeige, link: t.link, rabatt: t.partner?.rabatt ?? 0, mitAktion: !!t.partner?.mitAktion, linkGueltig: t.linkGueltig } : null);
  const box = $('#dlg-pa-ergebnis');
  const zeilen = [];
  zeilen.push(`<p><b class="empf-ok">✅ ${d.modus === 'aendern' ? 'Gespeichert' : 'Freigeschaltet'}: ${esc(d.name)}</b></p>`);
  if (p) {
    zeilen.push(`<p class="muted">Rabatt für Bestellende ${esc(empfPct(p.rabatt))}${p.rabatt > 0 ? ` (${p.mitAktion ? 'mit Aktion kombinierbar' : 'nicht mit Aktion'})` : ' – nur Zuordnung'} · Satz ${t?.prozent === null || t?.prozent === undefined ? 'Standard' : esc(empfPct(t.prozent))}${p.linkGueltig === false ? ' · <b>Link gilt gerade nicht</b> (Programm aus)' : ''}</p>`);
    if (p.link) zeilen.push(`<label>Link<div class="bn-link"><input readonly value="${esc(p.link)}" aria-label="Link"><button class="ghost mini" data-copy="${esc(p.link)}">Link kopieren</button></div></label>`);
    zeilen.push(`<label style="margin-top:10px">Code<div class="bn-link"><input readonly value="${esc(p.codeAnzeige || p.code)}" aria-label="Code"><button class="ghost mini" data-copy="${esc(p.codeAnzeige || p.code)}">Code kopieren</button></div></label>`);
    if (t && !t.zustimmungAt) zeilen.push(`<p class="muted" style="margin-top:8px">Bis ${esc(d.name)} im Konto den Teilnahmebedingungen zustimmt, sehen Bestellende statt „${esc(t.alias)}“ nur den Code; auszahlen kannst du erst danach.</p>`);
  }
  const m = r.mail;
  if (m) {
    const ok = EMPF_MAIL_OK.includes(m.status);
    zeilen.push(`<div class="hint ${ok ? 'info' : ''}" style="margin-top:12px">${ok ? `Mail an ${esc(d.email)} ist unterwegs.` : `E-Mail nicht verschickt (${esc(m.status === 'deaktiviert' ? 'Versand ist aus' : m.error || m.status)}) – gib Link und Code selbst weiter.`}</div>`);
  } else if (!r.hinweis) {
    zeilen.push(`<div class="hint" style="margin-top:12px">Keine Mail verschickt – gib Link und Code selbst weiter${d.modus === 'aendern' ? '' : ' oder schick sie später über „✉️ Mail senden“'}.</div>`);
  }
  if (r.hinweis) zeilen.push(`<div class="hint" style="margin-top:12px">${esc(r.hinweis)}</div>`);
  box.innerHTML = zeilen.join('');
  box.hidden = false;
  $('#dlg-pa-form').hidden = true;
  $('#dlg-pa-abbr').hidden = true;
  const ok = $('#dlg-pa-ok');
  ok.textContent = 'Schließen';
  ok.disabled = false;
  ok.onclick = () => $('#dlg-partner').close();
  toast(d.modus === 'aendern' ? 'Freischaltung gespeichert' : `${d.name} freigeschaltet – Link und Code gelten sofort`, 'ok');
}
function empfEndeFrage(userId) { EMPF_ENDE_FRAGE = userId; empfZeigen(); }
async function empfEnde(userId) {
  const mail = !!$('#empf-ende-mail')?.checked;
  const r = await api('/api/admin/empfehlung/freischaltung-ende', { method: 'POST', body: JSON.stringify({ userId, mail }) });
  const unterwegs = !!r.mail && EMPF_MAIL_OK.includes(r.mail.status);
  if (empfUebernehmen(r, `Freischaltung beendet – Link und Code gelten nicht mehr${unterwegs ? '; die Mail an die Person ist unterwegs' : ''}`)) {
    EMPF_ENDE_FRAGE = '';
    empfZeigen();
    empfKundenAuffrischen();
    if (r.hinweis) toast(`ℹ️ ${r.hinweis}`, 'info', 9000);
  }
}
async function empfPartnerMail(userId) {
  const r = await api('/api/admin/empfehlung/partner-mail', { method: 'POST', body: JSON.stringify({ userId }) });
  if (!r.ok) return toast(`❌ ${r.error || 'Mail nicht verschickt'}`, 'err', 6000);
  const ok = EMPF_MAIL_OK.includes(r.mail?.status);
  toast(ok ? '✉️ Mail mit Link und Code ist unterwegs' : `E-Mail nicht verschickt (${r.mail?.status === 'deaktiviert' ? 'Versand ist aus' : r.mail?.error || r.mail?.status || 'Fehler'}) – Link und Code stehen in der Tabelle zum Kopieren`, ok ? 'ok' : 'err', 7000);
  empfLaden(true);
}
// Eingaben im Dialog und in der Suche (Delegation: der Bereich wird neu gezeichnet)
document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t?.id === 'empf-suche') {
    EMPF_SUCHE = t.value;
    const box = $('#empf-treffer');
    if (box) box.innerHTML = empfTrefferHTML();
    if (EMPF_SUCHE.trim().length >= 2) empfSucheLaden();
    return;
  }
  if (t?.id === 'dlg-pa-rabatt') empfPaAktionSperre();
  if (t?.id && Object.values(EMPF_PA_FELD).includes(t.id)) t.classList.remove('feld-fehler');
  // Ändern: neuer Code → Mail von selbst an (die Person braucht ihn), einmal je Dialog
  if (t?.id === 'dlg-pa-code' && EMPF_DLG?.modus === 'aendern' && !EMPF_DLG.mailAuto && empfCodeNorm(t.value) && empfCodeNorm(t.value) !== EMPF_DLG.code) {
    EMPF_DLG.mailAuto = true;
    $('#dlg-pa-mail').checked = true;
  }
});
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter' || !ev.target?.closest?.('#dlg-pa-form') || ev.target.type === 'checkbox') return;
  ev.preventDefault();
  if (!$('#dlg-pa-ok').disabled) empfPartnerSpeichern();
});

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
    return `<li>Position ${Number(p.zeile) + 1} · ${p.art === 'galerie' ? 'Galerie-Entwurf' : 'Link/Code'} · ${name(p.userId)}: ${empfPct(p.prozent)} von ${money(p.basis)} = <b>${money(p.voll ?? p.betrag)}</b>${wirksam}${st}</li>`;
  }).join('');
  // Herkunft: Code im Gutscheinfeld der Kasse (quelle 'code', ggf. mit Partner-Rabatt) bzw. Link oder Teilen-Link (ältere Bestellungen ohne quelle)
  const em = o.empfehlung;
  const k = em ? empfKonto(em.userId) : null;
  const codeTxt = em ? `<code>${esc(empfCode(em.code, k?.codeEigen === true && k.code === em.code))}</code>` : '';
  const rabatt = info?.rabatt || (o.coupon?.empfehlung === true ? { code: o.coupon.code, prozent: o.coupon.value, off: o.coupon.off } : null);
  const link = !em ? '' : em.quelle === 'code'
    ? `<p>Über den Code ${codeTxt} in der Kasse${rabatt ? ` (Rabatt ${esc(empfPct(rabatt.prozent))}: −${money(rabatt.off)})` : ' (ohne Rabatt)'} – Konto ${name(em.userId)}</p>`
    : `<p>Über Link oder Teilen-Link von ${name(em.userId)} · Code ${codeTxt}${rabatt ? ` · Rabatt-Code in der Kasse (${esc(empfPct(rabatt.prozent))}: −${money(rabatt.off)})` : ''}</p>`;
  const ohne = !prov.length ? `<p class="muted">${o.completedAt ? 'Keine Provision (Programm aus, Teilnahme beendet/gesperrt oder eigene Bestellung).' : 'Provision entsteht erst mit dem Abschluss der Kasse.'}</p>` : '';
  return `<div class="sect"><h3>🤝 Empfehlung</h3>${link}${ohne}${liste ? `<ul style="margin:6px 0 0;padding-left:18px">${liste}</ul>` : ''}
    <p class="muted" style="margin-top:6px;font-size:.78rem">Kunde, Beleg und Bestellmails sehen davon nichts${rabatt ? ' (ein Rabatt-Code steht dort nur als Gutschein, ohne Namen)' : ''}.</p></div>`;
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
