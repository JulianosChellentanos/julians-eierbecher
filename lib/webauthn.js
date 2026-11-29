// formsam — Passkeys (WebAuthn Level 2) ohne Fremdpakete: nur node:crypto.
//   cborLesen        kleine CBOR-Dekodierung (nur was WebAuthn braucht: Ganzzahlen, Bytes, Text, Array, Map, true/false/null)
//   coseZuJwk        COSE-Schlüssel → JWK für ES256 (-7, P-256), EdDSA (-8, Ed25519) und RS256 (-257, ≥ 2048 Bit)
//   authDataLesen    authenticatorData: rpIdHash, Flags, Zähler, bei Registrierung AAGUID, Credential-ID und öffentlicher Schlüssel
//   registrierungPruefen / anmeldungPruefen   Antworten von navigator.credentials.create bzw. .get prüfen
// Attestation: Format egal („none“ angefordert), das Statement wird nicht geprüft — das attestationObject wird aber vollständig
// gelesen (fmt, attStmt, authData mit AT-Flag). Alle Fehler sind WebAuthnFehler mit kurzem deutschem Text und einem Code (für das
// Protokoll, ohne Geheimnisse). Die Zeichenketten aus dem Browser kommen als base64url.
import crypto from 'node:crypto';

export const ALG_ES256 = -7;
export const ALG_EDDSA = -8;
export const ALG_RS256 = -257;
/** erlaubte Algorithmen in der Reihenfolge der Vorliebe (pubKeyCredParams) */
export const ALGS = [ALG_ES256, ALG_EDDSA, ALG_RS256];
const TRANSPORTE = ['usb', 'nfc', 'ble', 'internal', 'hybrid', 'smart-card'];

export class WebAuthnFehler extends Error {
  constructor(code, text) { super(text); this.code = code; }
}
const fehler = (code, text) => new WebAuthnFehler(code, text);

export const b64u = (buf) => Buffer.from(buf).toString('base64url');
/** base64url (ohne/mit Auffüllung) → Buffer; nur gültige Zeichen, höchstens max Zeichen */
export function vonB64u(s, max = 16384) {
  if (typeof s !== 'string' || s.length > max || !/^[A-Za-z0-9_-]*={0,2}$/.test(s)) throw fehler('format', 'Ungültige Passkey-Antwort');
  return Buffer.from(s, 'base64url');
}
/** Zwei Zeichenketten in konstanter Zeit vergleichen (über SHA-256, damit auch die Länge nichts verrät) */
export function gleich(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const h = (s) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(h(a), h(b)) && a.length === b.length;
}
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest();

// ---------------------------------------------------------------------------
// CBOR (RFC 8949), nur der Teil, den Authenticatoren liefern: bestimmte Längen, keine Tags, keine Gleitkommazahlen.
// → [Wert, Position danach]; Maps werden zu Map (Schlüssel Zahl oder Text, doppelte Schlüssel sind ein Fehler).
// ---------------------------------------------------------------------------
export function cborLesen(b, pos = 0, tiefe = 0) {
  if (!Buffer.isBuffer(b)) b = Buffer.from(b);
  if (tiefe > 16) throw fehler('cbor', 'CBOR zu tief verschachtelt');
  const brauche = (n) => { if (pos + n > b.length) throw fehler('cbor', 'CBOR zu kurz'); };
  brauche(1);
  const ib = b[pos++], major = ib >> 5, ai = ib & 31;
  if (major === 7) {
    if (ai === 20) return [false, pos];
    if (ai === 21) return [true, pos];
    if (ai === 22) return [null, pos];
    if (ai === 23) return [undefined, pos];
    throw fehler('cbor', 'CBOR: Gleitkommazahl oder unbekannter Einfachwert');
  }
  let n;
  if (ai < 24) n = ai;
  else if (ai === 24) { brauche(1); n = b[pos]; pos += 1; }
  else if (ai === 25) { brauche(2); n = b.readUInt16BE(pos); pos += 2; }
  else if (ai === 26) { brauche(4); n = b.readUInt32BE(pos); pos += 4; }
  else if (ai === 27) {
    brauche(8);
    const big = b.readBigUInt64BE(pos); pos += 8;
    if (big > BigInt(Number.MAX_SAFE_INTEGER)) throw fehler('cbor', 'CBOR: Zahl zu groß');
    n = Number(big);
  } else throw fehler('cbor', 'CBOR: unbestimmte Länge wird nicht unterstützt');
  switch (major) {
    case 0: return [n, pos];
    case 1: return [-1 - n, pos];
    case 2: brauche(n); return [b.subarray(pos, pos + n), pos + n];
    case 3: brauche(n); return [b.toString('utf8', pos, pos + n), pos + n];
    case 4: {
      if (n > 1024) throw fehler('cbor', 'CBOR: Liste zu lang');
      const arr = [];
      for (let i = 0; i < n; i++) { let v; [v, pos] = cborLesen(b, pos, tiefe + 1); arr.push(v); }
      return [arr, pos];
    }
    case 5: {
      if (n > 1024) throw fehler('cbor', 'CBOR: Map zu groß');
      const m = new Map();
      for (let i = 0; i < n; i++) {
        let k, v;
        [k, pos] = cborLesen(b, pos, tiefe + 1);
        if (typeof k !== 'number' && typeof k !== 'string') throw fehler('cbor', 'CBOR: ungültiger Map-Schlüssel');
        if (m.has(k)) throw fehler('cbor', 'CBOR: doppelter Map-Schlüssel');
        [v, pos] = cborLesen(b, pos, tiefe + 1);
        m.set(k, v);
      }
      return [m, pos];
    }
    default: throw fehler('cbor', 'CBOR: Tags werden nicht unterstützt');
  }
}
/** Ganzer Puffer als genau ein CBOR-Wert (überzählige Bytes sind ein Fehler) */
export function cborGanz(buf) {
  const [v, ende] = cborLesen(buf, 0);
  if (ende !== buf.length) throw fehler('cbor', 'CBOR: überzählige Bytes');
  return v;
}

// ---------------------------------------------------------------------------
// COSE-Schlüssel (RFC 9053) → JWK. Prüft Kurve, Längen und lässt node:crypto den Schlüssel einlesen (ungültige Punkte fallen dort auf).
// ---------------------------------------------------------------------------
const istBytes = (v, len) => Buffer.isBuffer(v) && (len === undefined || v.length === len);
export function coseZuJwk(cose) {
  if (!(cose instanceof Map)) throw fehler('schluessel', 'Öffentlicher Schlüssel fehlt');
  const kty = cose.get(1), alg = cose.get(3);
  if (!ALGS.includes(alg)) throw fehler('algorithmus', 'Dieser Schlüsseltyp wird nicht unterstützt');
  let jwk;
  if (alg === ALG_ES256) {
    if (kty !== 2 || cose.get(-1) !== 1 || !istBytes(cose.get(-2), 32) || !istBytes(cose.get(-3), 32)) throw fehler('schluessel', 'Ungültiger ES256-Schlüssel');
    jwk = { kty: 'EC', crv: 'P-256', x: b64u(cose.get(-2)), y: b64u(cose.get(-3)) };
  } else if (alg === ALG_EDDSA) {
    if (kty !== 1 || cose.get(-1) !== 6 || !istBytes(cose.get(-2), 32)) throw fehler('schluessel', 'Ungültiger Ed25519-Schlüssel');
    jwk = { kty: 'OKP', crv: 'Ed25519', x: b64u(cose.get(-2)) };
  } else {
    const n = cose.get(-1), e = cose.get(-2);
    if (kty !== 3 || !istBytes(n) || !istBytes(e) || n.length < 256 || n.length > 1024 || e.length < 1 || e.length > 8) throw fehler('schluessel', 'Ungültiger RSA-Schlüssel');
    jwk = { kty: 'RSA', n: b64u(n), e: b64u(e) };
  }
  let key;
  try { key = crypto.createPublicKey({ key: jwk, format: 'jwk' }); } catch { throw fehler('schluessel', 'Ungültiger öffentlicher Schlüssel'); }
  if (alg === ALG_RS256 && !(key.asymmetricKeyDetails?.modulusLength >= 2048)) throw fehler('schluessel', 'RSA-Schlüssel zu kurz');
  return { jwk, alg };
}

// ---------------------------------------------------------------------------
// authenticatorData (WebAuthn § 6.1): rpIdHash(32) · Flags(1) · Zähler(4) · [AAGUID(16) · Länge(2) · Credential-ID · COSE-Schlüssel] · [Erweiterungen]
// ---------------------------------------------------------------------------
export const FLAG_UP = 0x01, FLAG_UV = 0x04, FLAG_AT = 0x40, FLAG_ED = 0x80;
export function authDataLesen(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 37) throw fehler('authdata', 'authenticatorData zu kurz');
  const flags = buf[32];
  const out = { rpIdHash: buf.subarray(0, 32), flags, up: !!(flags & FLAG_UP), uv: !!(flags & FLAG_UV), signCount: buf.readUInt32BE(33), cred: null };
  let pos = 37;
  if (flags & FLAG_AT) {
    if (pos + 18 > buf.length) throw fehler('authdata', 'authenticatorData: Schlüsselangaben fehlen');
    const aaguid = buf.subarray(pos, pos + 16);
    const len = buf.readUInt16BE(pos + 16);
    pos += 18;
    if (len < 16 || len > 1023 || pos + len > buf.length) throw fehler('authdata', 'authenticatorData: ungültige Credential-ID');
    const credId = buf.subarray(pos, pos + len);
    pos += len;
    const [cose, ende] = cborLesen(buf, pos);
    pos = ende;
    out.cred = { aaguid: aaguid.toString('hex'), credId, cose };
  }
  if (flags & FLAG_ED) { const [, ende] = cborLesen(buf, pos); pos = ende; }
  if (pos !== buf.length) throw fehler('authdata', 'authenticatorData: überzählige Bytes');
  return out;
}

/**
 * clientDataJSON prüfen: Typ, Challenge (einmalig ausgegeben), Herkunft, kein crossOrigin — typstreng wie WebAuthn § 5.8.1
 * (type, challenge, origin sind Text, crossOrigin fehlt oder ist false; alles andere wird abgelehnt, auch "true" als Text)
 */
function clientDataPruefen(raw, { typ, challenge, origins }) {
  if (raw.length > 8192) throw fehler('clientdata', 'clientDataJSON zu groß');
  let cd;
  try { cd = JSON.parse(raw.toString('utf8')); } catch { throw fehler('clientdata', 'clientDataJSON ungültig'); }
  if (!cd || typeof cd !== 'object' || Array.isArray(cd)) throw fehler('clientdata', 'clientDataJSON ungültig');
  if (cd.type !== typ) throw fehler('typ', 'Falscher Vorgang');
  if (typeof cd.challenge !== 'string' || typeof challenge !== 'string' || !gleich(cd.challenge, challenge)) throw fehler('challenge', 'Anfrage abgelaufen oder schon benutzt – bitte noch einmal versuchen');
  if (typeof cd.origin !== 'string' || !origins.includes(cd.origin)) throw fehler('herkunft', 'Passkey von einer anderen Adresse');
  if (cd.crossOrigin !== undefined && cd.crossOrigin !== false) throw fehler('herkunft', 'Passkey aus einem fremden Rahmen');
  return cd;
}
/** Grundform einer PublicKeyCredential-Antwort (aus dem Browser als JSON mit base64url-Feldern; Felder nur als Text, vonB64u prüft) */
function antwortForm(a) {
  if (!a || typeof a !== 'object' || a.type !== 'public-key' || !a.response || typeof a.response !== 'object') throw fehler('format', 'Ungültige Passkey-Antwort');
  const rawId = vonB64u(a.rawId ?? a.id, 2048);
  if (!rawId.length || (a.id !== undefined && a.id !== b64u(rawId))) throw fehler('format', 'Ungültige Passkey-Kennung');
  return { rawId, id: b64u(rawId) };
}

/**
 * Registrierung (navigator.credentials.create) prüfen.
 * @param {object} p.antwort     { id, rawId, type, response: { clientDataJSON, attestationObject, transports? } }
 * @param {string} p.challenge   ausgegebene Challenge (base64url)
 * @param {string[]} p.origins   erlaubte Herkünfte
 * @param {string} p.rpId
 * → { id, publicKey (JWK), alg, signCount, transports, aaguid, fmt }
 */
export function registrierungPruefen({ antwort, challenge, origins, rpId }) {
  const { rawId } = antwortForm(antwort);
  const r = antwort.response;
  clientDataPruefen(vonB64u(r.clientDataJSON), { typ: 'webauthn.create', challenge, origins });
  const att = cborGanz(vonB64u(r.attestationObject, 65536));
  if (!(att instanceof Map) || typeof att.get('fmt') !== 'string' || !(att.get('attStmt') instanceof Map) || !Buffer.isBuffer(att.get('authData'))) {
    throw fehler('attestation', 'attestationObject ungültig');
  }
  const ad = authDataLesen(att.get('authData'));
  if (!ad.rpIdHash.equals(sha256(Buffer.from(rpId)))) throw fehler('rpid', 'Passkey für eine andere Adresse');
  if (!ad.up) throw fehler('flags', 'Keine Bestätigung am Gerät (UP)');
  if (!ad.uv) throw fehler('flags', 'Keine Nutzerprüfung am Gerät (PIN, Fingerabdruck, Gesicht)');
  if (!ad.cred) throw fehler('authdata', 'Kein Schlüssel in der Antwort');
  if (!ad.cred.credId.equals(rawId)) throw fehler('format', 'Passkey-Kennung passt nicht zum Schlüssel');
  const { jwk, alg } = coseZuJwk(ad.cred.cose);
  const transports = Array.isArray(r.transports) ? [...new Set(r.transports.filter((t) => TRANSPORTE.includes(t)))].slice(0, 6) : [];
  return { id: b64u(rawId), publicKey: jwk, alg, signCount: ad.signCount, transports, aaguid: ad.cred.aaguid, fmt: att.get('fmt').slice(0, 32) };
}

/**
 * Anmeldung (navigator.credentials.get) prüfen.
 * @param {object} p.antwort     { id, rawId, type, response: { clientDataJSON, authenticatorData, signature, userHandle } }
 * @param {object} p.passkey     gespeicherter Passkey { id, publicKey (JWK), alg, signCount }
 * @param {string} p.userHandle  erwartete Benutzerkennung (base64url) — muss in der Antwort stehen (auffindbare Zugangsdaten)
 * → { signCount (neuer Zähler), zaehlerNull (gespeichert > 0, gemeldet 0: angenommen, aber auffällig) };
 *   Zähler-Rückschritt (beide > 0, neu ≤ alt) → WebAuthnFehler mit code 'zaehler' (geklonter Schlüssel?)
 */
export function anmeldungPruefen({ antwort, challenge, origins, rpId, passkey, userHandle }) {
  const { id } = antwortForm(antwort);
  if (!passkey || !gleich(id, String(passkey.id || ''))) throw fehler('unbekannt', 'Passkey unbekannt');
  const r = antwort.response;
  const cdRaw = vonB64u(r.clientDataJSON);
  clientDataPruefen(cdRaw, { typ: 'webauthn.get', challenge, origins });
  const adRaw = vonB64u(r.authenticatorData, 65536);
  const ad = authDataLesen(adRaw);
  if (!ad.rpIdHash.equals(sha256(Buffer.from(rpId)))) throw fehler('rpid', 'Passkey für eine andere Adresse');
  if (!ad.up) throw fehler('flags', 'Keine Bestätigung am Gerät (UP)');
  if (!ad.uv) throw fehler('flags', 'Keine Nutzerprüfung am Gerät (PIN, Fingerabdruck, Gesicht)');
  if (userHandle !== undefined) {
    const uh = r.userHandle == null ? '' : b64u(vonB64u(r.userHandle, 256));
    if (!uh || !gleich(uh, String(userHandle))) throw fehler('benutzer', 'Passkey gehört zu einem anderen Benutzer');
  }
  const sig = vonB64u(r.signature, 2048);
  const daten = Buffer.concat([adRaw, sha256(cdRaw)]);
  let ok = false;
  try {
    const key = crypto.createPublicKey({ key: passkey.publicKey, format: 'jwk' });
    if (passkey.alg === ALG_ES256) ok = crypto.verify('sha256', daten, { key, dsaEncoding: 'der' }, sig);
    else if (passkey.alg === ALG_RS256) ok = crypto.verify('sha256', daten, { key, padding: crypto.constants.RSA_PKCS1_PADDING }, sig);
    else if (passkey.alg === ALG_EDDSA) ok = crypto.verify(null, daten, key, sig);
  } catch { ok = false; }
  if (!ok) throw fehler('signatur', 'Signatur ungültig');
  // Zähler: zählen beide (gespeicherter und neuer > 0) und geht er nicht vorwärts, ist der Schlüssel womöglich kopiert worden
  const alt = Number(passkey.signCount) || 0;
  if (ad.signCount > 0 && alt > 0 && ad.signCount <= alt) throw fehler('zaehler', 'Passkey-Zähler läuft rückwärts – Anmeldung abgelehnt');
  return { signCount: Math.max(alt, ad.signCount), zaehlerNull: alt > 0 && ad.signCount === 0 };
}

/** Optionen für navigator.credentials.create (Browser wandelt challenge/user.id/excludeCredentials[].id aus base64url) */
export function registrierungsOptionen({ challenge, rpId, rpName, benutzer, ausschliessen = [] }) {
  return {
    challenge, timeout: 300000, attestation: 'none',
    rp: { id: rpId, name: rpName },
    user: { id: benutzer.userHandle, name: benutzer.email || benutzer.name, displayName: benutzer.name },
    pubKeyCredParams: ALGS.map((alg) => ({ type: 'public-key', alg })),
    excludeCredentials: ausschliessen.map((p) => ({ type: 'public-key', id: p.id, ...(p.transports?.length ? { transports: p.transports } : {}) })),
    authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
  };
}
/** Optionen für navigator.credentials.get — ohne erlaubte Liste: auffindbare Zugangsdaten (der Browser bietet alle Passkeys der Adresse an) */
export function anmeldeOptionen({ challenge, rpId, erlaubt = [] }) {
  return {
    challenge, rpId, timeout: 300000, userVerification: 'required',
    allowCredentials: erlaubt.map((p) => ({ type: 'public-key', id: p.id, ...(p.transports?.length ? { transports: p.transports } : {}) })),
  };
}
