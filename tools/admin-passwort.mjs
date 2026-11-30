// formsam — Passwort des (ersten) Inhabers auf dem Server setzen (ohne Admin-Oberfläche), z. B. wenn Passkey und Passwort verloren
// sind oder nach der Neuinstallation.
// Aufruf (im Projektordner, Shop-Server vorher stoppen — er hält Einstellungen und Admin-Benutzer im Speicher und würde sie überschreiben):
//   node tools/admin-passwort.mjs <neues-passwort>   setzt das Passwort (8–200 Zeichen)
//   node tools/admin-passwort.mjs --zufall           erzeugt ein zufälliges Passwort und zeigt es einmal an
// Gesetzt wird das Passwort des Haupt-Inhabers = erster aktiver Inhaber in data/admins.json (gibt es keinen aktiven, wird der erste
// Inhaber wieder aktiv; gibt es gar keinen, entsteht ein Inhaber-Konto „Inhaber“). Seine Admin-Sitzungen enden. Gespeichert wird nur
// der scrypt-Hash (Format wie server.js: scrypt$salt$hash) — in admins.json und zusätzlich als settings.adminKeyHash (Rückweg auf eine
// ältere Fassung, Kopf x-admin-key); settings.adminsSync merkt sich den Abgleich. Ein altes Klartext-adminKey wird durch einen
// zufälligen Platzhalter ersetzt (adminKeyPlatzhalter = SHA-256 davon, wie server.js — eine ältere Fassung sperrt damit den Admin,
// statt das frühere Standard-Passwort zu nehmen). Datenordner wie beim Server: DATA_DIR=… (Standard: ./data).
// Fehlt settings.json, entsteht eine mit nur dem Passwort (der Server ergänzt beim Start die Standardwerte und legt admins.json an).
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const arg = process.argv[2];
if (!arg) {
  console.error('Aufruf: node tools/admin-passwort.mjs <neues-passwort> | --zufall   (Shop-Server vorher stoppen)');
  process.exit(1);
}
const zufall = arg === '--zufall';
const pw = zufall ? crypto.randomBytes(15).toString('base64url') : arg.trim();
if (pw.length < 8 || pw.length > 200) { console.error('❌ Admin-Passwort: 8 bis 200 Zeichen'); process.exit(1); }
// wie server.js ADMIN_STANDARD_PW: früher veröffentlichte Standard-Passwörter gelten nie als neues Passwort
if (['formsam-admin', 'ovju-admin'].includes(pw)) { console.error('❌ Das ist ein früher veröffentlichtes Standard-Passwort – bitte ein eigenes wählen.'); process.exit(1); }

const dir = path.resolve(process.env.DATA_DIR || 'data');
const lies = (file, leer) => {
  if (!existsSync(file)) return leer;
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (err) {
    console.error(`❌ ${file} ist beschädigt (${err.message}) – bitte erst reparieren oder aus der Sicherung (/var/backups/formsam) zurückholen.`);
    process.exit(1);
  }
};
// nur für den Eigentümer lesbar (wie der Dienst mit UMask=0077) — Passwort-Hashes und Passkeys, auch bei sudo -u formsam mit Umask 002
const schreib = (file, wert) => { const tmp = `${file}.tmp-${process.pid}`; writeFileSync(tmp, JSON.stringify(wert, null, 2), { mode: 0o600 }); renameSync(tmp, file); };
const file = path.join(dir, 'settings.json');
const settings = lies(file, {});
if (!settings || typeof settings !== 'object' || Array.isArray(settings)) { console.error(`❌ ${file} ist kein JSON-Objekt – bitte erst reparieren.`); process.exit(1); }
mkdirSync(dir, { recursive: true });

const salt = crypto.randomBytes(16).toString('hex');
const hash = `scrypt$${salt}$${crypto.scryptSync(pw, salt, 32).toString('hex')}`;

// Admin-Benutzer (wie server.js: Datei { admins: [...] }, ältere Form als reine Liste wird gelesen) — nur, wenn es die Datei schon gibt;
// sonst legt der Server beim Start das Inhaber-Konto mit settings.adminKeyHash an
const adminsFile = path.join(dir, 'admins.json');
let wer = '';
if (existsSync(adminsFile)) {
  const roh = lies(adminsFile, null);
  const liste = Array.isArray(roh) ? roh : roh?.admins;
  if (!Array.isArray(liste)) { console.error(`❌ ${adminsFile}: Liste „admins“ fehlt – bitte erst reparieren.`); process.exit(1); }
  let a = liste.find((x) => x && x.rolle === 'inhaber' && x.aktiv !== false) || liste.find((x) => x && x.rolle === 'inhaber');
  if (!a) {
    a = { id: crypto.randomUUID(), name: 'Inhaber', email: '', rolle: 'inhaber', passkeys: [], createdAt: new Date().toISOString(), lastLoginAt: null, userHandle: crypto.randomBytes(16).toString('base64url'), einladung: null };
    liste.unshift(a);
  }
  a.pwHash = hash;
  a.aktiv = true;
  wer = ` für den Inhaber „${a.name}“${a.email ? ` (${a.email})` : ''}`;
  schreib(adminsFile, { admins: liste });
  // seine Admin-Sitzungen beenden (Datei nur mit SHA-256-Schlüsseln)
  const sitzFile = path.join(dir, 'admin-sitzungen.json');
  if (existsSync(sitzFile)) {
    try {
      const s = JSON.parse(readFileSync(sitzFile, 'utf8'));
      for (const [k, v] of Object.entries(s)) if (v?.adminId === a.id) delete s[k];
      schreib(sitzFile, s);
    } catch { /* beschädigt: der Server legt sie beim Start beiseite */ }
  }
}
settings.adminKeyHash = hash;
settings.adminsSync = hash;
settings.adminKey = crypto.randomBytes(24).toString('base64url');
settings.adminKeyPlatzhalter = crypto.createHash('sha256').update(settings.adminKey).digest('hex');
schreib(file, settings);
console.log(`✅ Admin-Passwort gesetzt${wer}${zufall ? `: ${pw}  (wird nicht gespeichert – bitte notieren)` : ''} — ${file}. Jetzt den Shop-Server (neu) starten.`);
