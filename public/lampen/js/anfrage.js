// formsam — Lampenschirme: Formular „Diesen Schirm anfragen“ auf /lampen (Abschnitt #ls-anfrage, Gerüst aus lib/lampen-seite.js)
//   initAnfrage()                                   — verdrahtet #ls-formular (einmal; weitere Aufrufe tun nichts)
//   schirmEintragen({ zusammenfassung, link })      — schreibt den aktuellen Schirm oben in die Nachricht:
//                                                       Mein Schirm: Kuppel · Plissee · Salbei · Ø 220 × 160 mm
//                                                       https://…/lampen?s=…
//                                                     Ein früherer Eintrag wird ersetzt, von Hand Getipptes bleibt stehen. → true, wenn
//                                                     etwas eingetragen wurde. Läuft auch ohne vorheriges initAnfrage().
//                                                     Lampen – Preisschätzung: schaetzung { von, bis, text } (freiwillig) gehört
//                                                     zu genau diesem Eintrag — sie geht als lampenSchaetzung { von, bis } mit,
//                                                     solange der Eintrag in der Nachricht steht, und #ls-anfrage-preis nennt sie.
//   schaetzungNachtragen(schaetzung)                — Schätzung zum zuletzt eingetragenen Schirm nachreichen (das Netz war beim
//                                                     Eintragen noch nicht fertig); ohne Eintrag tut es nichts.
// Gesendet wird an die Anfrage-Schnittstelle des Shops, wie beim Dialog „Individuelles Angebot“ der Startseite (public/js/anfrage.js):
// POST /api/anfrage { anlass: 'angebot', name, email, nachricht, website } → Meldung an den Shop; die Antwort kommt von Hand von der
// Antwortadresse (keine automatische Mail an die angegebene Adresse). Das unsichtbare Fallen-Feld „website“ geht unverändert mit — der
// Server verwirft Ausgefülltes still. Die Prüfungen hier sind dieselben wie am Server (Name 2–80 Zeichen ohne < >, gültige E-Mail,
// Nachricht 1–3000 Zeichen), nur früher und am Feld; der Server prüft trotzdem alles selbst.
// Eigenständig: kein Import aus public/js/ (die Seite /lampen lädt weder Konto noch Preise der Startseite).

const NAME_MAX = 80;
const EMAIL_MAX = 254;
const NACHRICHT_MAX = 3000;      // Zeichen = Unicode-Codepunkte, wie am Server
const ZUSAMMEN_MAX = 240;        // Zeile „Mein Schirm: …“ (ohne den Vorsatz)
const LINK_MAX = 600;            // längere Links blieben in der Mail kaum klickbar — dann lieber gar keiner als ein abgeschnittener
const VORSATZ = 'Mein Schirm: ';
// Früherer Eintrag: die Zeile mit dem Vorsatz, gleich darunter (freiwillig) die Zeile mit dem Link
const EINTRAG = /^Mein Schirm: [^\n]*(?:\n(?:https?:\/\/|\/lampen\b)[^\s]*)?/m;
// Wortlaut wie emailLokalFehler in public/js/auth.js bzw. lib/eingaben.js
const EMAIL_LOKAL_FEHLER = 'Vor dem @ gehen leider keine Umlaute, kein ß und keine anderen Sonderzeichen – solche Adressen erreichen unsere E-Mails nicht zuverlässig. Bitte gib eine E-Mail-Adresse ohne sie an (in der Domain nach dem @ sind Umlaute in Ordnung).';
const FELDER = ['name', 'email', 'nachricht'];

const $ = (id) => document.getElementById(id);
let verdrahtet = false;
let sendet = false;
let eingetragen = '';            // der zuletzt von schirmEintragen geschriebene Block (zum Wiederfinden, auch wenn er mitten im Text steht)
// Lampen – Preisschätzung zum eingetragenen Block (null = keine; der Server prüft sie selbst und lässt Unplausibles weg)
let eingetragenSchaetzung = null;
const schaetzungGueltig = (s) => (s && Number.isInteger(s.von) && Number.isInteger(s.bis) && s.von > 0 && s.von <= s.bis && typeof s.text === 'string' && s.text.trim()
  ? { von: s.von, bis: s.bis, text: s.text.trim() } : null);
/** Steht der eingetragene Schirm noch in der Nachricht? (Nur dann gehört die Schätzung zur Anfrage) */
function schirmInNachricht() {
  const f = $('ls-nachricht');
  return !!(eingetragen && f && String(f.value).replace(/\r\n?/g, '\n').includes(eingetragen));
}
/** Satz über dem Knopf: welche Schätzung mitgeht — oder versteckt */
function zeigeAnfragePreis() {
  const el = $('ls-anfrage-preis');
  if (!el) return;
  const s = schirmInNachricht() ? eingetragenSchaetzung : null;
  const t = s ? `Preisschätzung für den Schirm in deiner Nachricht: ${s.text} (unverbindlich). Sie geht mit deiner Anfrage an uns.` : '';
  if (el.textContent !== t) el.textContent = t;
  el.hidden = !t;
}
export function schaetzungNachtragen(schaetzung) {
  if (!eingetragen) return;
  eingetragenSchaetzung = schaetzungGueltig(schaetzung);
  zeigeAnfragePreis();
}

const zeichen = (text) => [...text].length;
const eineZeile = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
/** Auf höchstens n Zeichen kürzen, ohne ein Zeichenpaar (Emoji) zu zerteilen */
const gekuerzt = (text, n) => { const z = [...text]; return z.length > n ? `${z.slice(0, n - 1).join('').trimEnd()}…` : text; };

/* ---------- Fehler am Feld, Meldung über dem Knopf ---------- */
function feldFehler(feld, text) {
  const el = $(`ls-${feld}`);
  if (!el) return;
  const id = `ls-${feld}-fehler`;
  let p = $(id);
  if (!text) {
    p?.remove();
    el.removeAttribute('aria-invalid');
    el.removeAttribute('aria-describedby');
    return;
  }
  if (!p) {
    p = document.createElement('p');
    p.className = 'ls-feld-fehler';
    p.id = id;
    el.after(p);
  }
  p.textContent = text;
  el.setAttribute('aria-invalid', 'true');
  el.setAttribute('aria-describedby', id);
}
function meldung(text) {
  const el = $('ls-form-meldung');
  if (!el) return;
  el.textContent = text || '';
  el.hidden = !text;
}
function allesFrei() {
  for (const f of FELDER) feldFehler(f, '');
  meldung('');
}
/** Fehler zeigen: am Feld, wenn der Server bzw. die Prüfung eines nennt — sonst über dem Knopf */
function fehler(text, feld = null) {
  if (feld && FELDER.includes(feld) && $(`ls-${feld}`)) {
    feldFehler(feld, text);
    $(`ls-${feld}`).focus();
  } else meldung(text);
}

/** Dieselben Regeln wie anfrageAus() in server.js → { feld, text } des ersten Fehlers oder null */
function pruefe({ name, email, nachricht }) {
  if (name.length < 2) return { feld: 'name', text: 'Bitte gib deinen Namen an.' };
  if (zeichen(name) > NAME_MAX || /[<>]/.test(name)) return { feld: 'name', text: `Bitte gib deinen Namen mit höchstens ${NAME_MAX} Zeichen und ohne < und > an.` };
  if (email.length > EMAIL_MAX || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { feld: 'email', text: 'Bitte gib eine gültige E-Mail-Adresse an – dorthin bekommst du unsere Antwort.' };
  }
  if (/[^\x21-\x7e]/.test(email.slice(0, email.lastIndexOf('@')))) return { feld: 'email', text: EMAIL_LOKAL_FEHLER };
  if (!nachricht) return { feld: 'nachricht', text: 'Bitte schreib uns kurz, was du dir wünschst.' };
  if (zeichen(nachricht) > NACHRICHT_MAX) return { feld: 'nachricht', text: `Die Nachricht ist zu lang (höchstens ${NACHRICHT_MAX} Zeichen).` };
  return null;
}

async function senden(form) {
  if (sendet) return;                       // kein doppeltes Absenden (Doppelklick, Enter während des Sendens)
  allesFrei();
  const werte = {
    name: $('ls-name').value.trim(),
    email: $('ls-email').value.trim(),
    nachricht: $('ls-nachricht').value.trim(),
  };
  // Lampen – Preisschätzung: nur zum Schirm, der in der Nachricht steht
  const mitSchaetzung = eingetragenSchaetzung && schirmInNachricht() ? { lampenSchaetzung: { von: eingetragenSchaetzung.von, bis: eingetragenSchaetzung.bis } } : {};
  const f = pruefe(werte);
  if (f) return fehler(f.text, f.feld);
  const knopf = form.querySelector('button[type="submit"]');
  const knopfText = knopf?.textContent;
  sendet = true;
  if (knopf) { knopf.disabled = true; knopf.setAttribute('aria-busy', 'true'); knopf.textContent = 'Wird gesendet …'; }
  try {
    let res;
    try {
      res = await fetch('/api/anfrage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ anlass: 'angebot', ...werte, ...mitSchaetzung, website: form.elements.website?.value || '' }),
      });
    } catch {
      return fehler('Keine Verbindung zum Shop – bitte prüf deine Internetverbindung und versuch es noch einmal.');
    }
    let r = null;
    try { r = await res.json(); } catch { /* keine JSON-Antwort (Wartung, Proxy-Fehler) */ }
    if (!r) return fehler('Der Shop antwortet gerade nicht – bitte versuch es gleich noch einmal.');
    if (!res.ok || !r.ok) return fehler(r.error || 'Das hat gerade nicht geklappt – bitte versuch es noch einmal.', r.feld || null);
    fertig(typeof r.antwortVon === 'string' ? r.antwortVon.trim() : '');
  } finally {
    sendet = false;
    if (knopf) { knopf.disabled = false; knopf.removeAttribute('aria-busy'); knopf.textContent = knopfText; }
  }
}

/** Gesendet: Formular weg, Bestätigung hin (mit Fokus, damit Screenreader und Tastatur dort weitermachen). Name und E-Mail bleiben für
 *  eine weitere Anfrage stehen, die Nachricht ist verschickt und wird geleert. */
function fertig(von) {
  const form = $('ls-formular');
  const kasten = $('ls-fertig');
  $('ls-nachricht').value = '';
  eingetragen = '';
  eingetragenSchaetzung = null; zeigeAnfragePreis();   // Lampen – Preisschätzung
  const text = $('ls-fertig-text');
  if (text) text.textContent = `Danke! Wir melden uns per E-Mail bei dir${von ? ` (von ${von})` : ''}.`;
  if (!kasten) return meldung(text ? text.textContent : 'Danke! Wir melden uns per E-Mail bei dir.');
  form.hidden = true;
  kasten.hidden = false;
  kasten.focus({ preventScroll: true });
  const ruhig = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  kasten.scrollIntoView({ block: 'nearest', behavior: ruhig ? 'auto' : 'smooth' });
}

export function initAnfrage() {
  const form = $('ls-formular');
  if (!form || verdrahtet) return;
  verdrahtet = true;
  form.addEventListener('submit', (ev) => { ev.preventDefault(); senden(form); });
  // Wer ein bemängeltes Feld anfasst, wird den Fehler los (geprüft wird beim nächsten Absenden neu)
  for (const f of FELDER) $(`ls-${f}`)?.addEventListener('input', () => { feldFehler(f, ''); meldung(''); });
  $('ls-nachricht')?.addEventListener('input', zeigeAnfragePreis);   // Lampen – Preisschätzung: Schirm aus der Nachricht gelöscht → Satz weg
}

export function schirmEintragen({ zusammenfassung = '', link = '', schaetzung = null } = {}) {
  const feld = $('ls-nachricht');
  const z = gekuerzt(eineZeile(zusammenfassung), ZUSAMMEN_MAX);
  if (!feld || !z) return false;
  const l = eineZeile(link);
  const block = `${VORSATZ}${z}${l && !/\s/.test(l) && l.length <= LINK_MAX ? `\n${l}` : ''}`;
  const alt = feld.value.replace(/\r\n?/g, '\n');
  let neu;
  if (eingetragen && alt.includes(eingetragen)) neu = alt.replace(eingetragen, () => block);
  else if (EINTRAG.test(alt)) neu = alt.replace(EINTRAG, () => block);     // nach dem Neuladen (der Browser stellt Formularfelder wieder her)
  else neu = alt.trim() ? `${block}\n\n${alt.replace(/^\n+/, '')}` : `${block}\n\n`;
  feld.value = neu;
  eingetragen = block;
  eingetragenSchaetzung = schaetzungGueltig(schaetzung); zeigeAnfragePreis();   // Lampen – Preisschätzung
  feldFehler('nachricht', '');
  meldung('');
  // Nach einer gesendeten Anfrage steht die Bestätigung da — für den nächsten Schirm kommt das Formular zurück
  const form = $('ls-formular');
  const kasten = $('ls-fertig');
  if (form?.hidden) { form.hidden = false; if (kasten) kasten.hidden = true; }
  return true;
}
