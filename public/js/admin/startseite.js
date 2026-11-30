// formsam Studio — Bereich „Startseite“ (Desktop-Startseite ab 701 px, settings.startseite, Prüfung lib/startseite.js).
// Klassisches Skript nach admin.js (nutzt $, $$, esc, DATA, NAV, SETTINGS_PANES, setDirty). Gespeichert wird über die Speichern-Leiste:
// admin.js saveSettings schickt startseitePatch() als „startseite“ mit (nur die Teile, deren Formular hier registriert ist — ein Teil, den
// diese Seite nicht kennt, bleibt auf dem Server unverändert), fillSettings ruft startseiteFuellen().
// Teile der Teams registrieren sich mit startseiteTeil({ schluessel: ['bewertungen', …], fuellen(st), patch() → { bewertungen: … } }):
//   Team vertrauen: js/admin/startseite-vertrauen.js (#st-vertrauen) — bewertungen, siegel, presse, aktion
//   Team designs:   js/admin/startseite-sets.js (#st-sets) — sets
// Hier selbst: social, kontakt (Karte „Social-Links & Kontakt“).
'use strict';

// Navigation: nach „Galerie-Entwürfe“; Einstellungs-Bereich (Speichern-Leiste)
NAV.splice(Math.max(0, NAV.findIndex(([id]) => id === 'galerie') + 1), 0, ['startseite', '🏠', 'Startseite']);
SETTINGS_PANES.push('startseite');

const STARTSEITE_TEILE = [];
/** Teil des Bereichs registrieren: { schluessel: [...], fuellen(startseite), patch() } */
function startseiteTeil(teil) { STARTSEITE_TEILE.push(teil); }
/** → Objekt für settings.startseite (nur registrierte Teile) oder null */
function startseitePatch() {
  const out = {};
  for (const t of STARTSEITE_TEILE) { try { Object.assign(out, t.patch() || {}); } catch (e) { console.error('Startseite:', e); } }
  return Object.keys(out).length ? out : null;
}
/** Gespeicherten Stand in alle Formulare (aus fillSettings) */
function startseiteFuellen() {
  const st = DATA?.settings?.startseite || {};
  for (const t of STARTSEITE_TEILE) { try { t.fuellen(st); } catch (e) { console.error('Startseite:', e); } }
}
/** Meldung des Servers gehört zum Bereich Startseite? (dann springt admin.js dorthin) */
const STARTSEITE_FEHLER = /^(Startseite|Social-Links|Instagram|Pinterest|YouTube|Facebook|TikTok|Kontakt|Erreichbarkeit|Beworbener Code|Hinweis zur Prüfung|Kundenstimme|Siegel|Presse|Set|Zuhause)\b/;
function startseiteFehler(msg) { return STARTSEITE_FEHLER.test(String(msg || '')); }

// --- Social-Links & Kontakt -------------------------------------------------
const ST_SOCIAL = [['instagram', 'Instagram'], ['pinterest', 'Pinterest'], ['youtube', 'YouTube'], ['facebook', 'Facebook'], ['tiktok', 'TikTok']];
startseiteTeil({
  schluessel: ['social', 'kontakt'],
  fuellen(st) {
    const box = $('#st-social');
    if (box && !box.children.length) {
      box.innerHTML = ST_SOCIAL.map(([k, n]) => `<label>${n}<input type="url" id="st-social-${k}" inputmode="url" placeholder="https://…" maxlength="300" autocomplete="off"></label>`).join('');
    }
    for (const [k] of ST_SOCIAL) { const el = $(`#st-social-${k}`); if (el) el.value = st.social?.[k] || ''; }
    $('#st-telefon').checked = st.kontakt?.telefonZeigen === true;
    $('#st-erreichbar').value = st.kontakt?.erreichbarkeit || '';
    const tel = String(DATA?.settings?.company?.phone || '').trim();
    $('#st-telefon-info').textContent = tel ? `(${tel})` : '— unter „Firma“ ist keine Telefonnummer eingetragen';
  },
  patch() {
    if (!$('#st-social-instagram')) return null;   // Formular noch nie gefüllt → nichts mitschicken
    return {
      social: Object.fromEntries(ST_SOCIAL.map(([k]) => [k, $(`#st-social-${k}`).value.trim()])),
      kontakt: { telefonZeigen: $('#st-telefon').checked, erreichbarkeit: $('#st-erreichbar').value.trim() },
    };
  },
});
