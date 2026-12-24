// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/passkey.js — the phone's own check of a face or a finger (WebAuthn), for signing in without the PIN.
//
//  The phone makes a pair of keys and keeps the private one behind its check: nobody can read it, not even this program. The name of the key
//  stays in the phone's storage, so the login page knows which one to ask for. A phone has one, of the last who turned it on.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. THE KEY OF THIS PHONE
//    2. ASKING THE PHONE
//    3. MAKING A KEY, SIGNING WITH IT
// ══════════════════════════════════════════════════════════════════════
import { ActionError } from './connection.js';
import { appName } from './look.js';
import { phoneMemory } from './phone-memory.js';

// ──────────────────────────────────────────────────────────────────────
//  1. THE KEY OF THIS PHONE
// ──────────────────────────────────────────────────────────────────────
const PASSKEY_KEY = 'quartz.passkey';
const PHONE_KEY   = 'quartz.passkey-phone';

// → { id: the name of the key, username: whose it is }, or null
export const keptPasskey = () => JSON.parse(phoneMemory.getItem(PASSKEY_KEY));
export const keepPasskey = (id, username) => phoneMemory.setItem(PASSKEY_KEY, JSON.stringify({ id, username }));
export const forgetPasskey = () => phoneMemory.removeItem(PASSKEY_KEY);

// ──────────────────────────────────────────────────────────────────────
//  2. ASKING THE PHONE
// ──────────────────────────────────────────────────────────────────────
const NOT_RECOGNIZED_TEXT = 'لم يكتمل التحقق من بصمتك. حاول مرة أخرى، أو استعمل رقمك السري.';
const NOT_MADE_TEXT       = 'لم يكتمل تشغيل البصمة. حاول مرة أخرى.';
const NOT_MADE_ON_APPLE   = 'لم يكتمل تشغيل البصمة. تأكد من إعدادات جهازك أن «سلسلة مفاتيح iCloud» مفعّلة، ثم حاول مرة أخرى.';
const CANNOT_TEXT         = 'هذا الجهاز لا يدعم الدخول ببصمة الوجه أو الإصبع.';

// Does this phone check faces or fingers, and is one set on it?
export async function canUsePasskey() {
  const keys = window.PublicKeyCredential;   // missing in an old browser
  return keys !== undefined && keys.isUserVerifyingPlatformAuthenticatorAvailable();
}

// notDoneText: when he cancelled, waited too long, or took the key out of his phone. The phone doesn't tell which.
async function askPhone(work, notDoneText) {
  try {
    return await work();
  } catch (error) {
    if (error.name === 'NotAllowedError') {
      throw new ActionError(notDoneText);
    }
    console.error(error);
    throw new ActionError(CANNOT_TEXT);
  }
}

// Bytes travel as base64url: base64 with two other signs, and nothing at its end.
const textOf = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const bytesOf = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (character) => character.charCodeAt(0));

// ──────────────────────────────────────────────────────────────────────
//  3. MAKING A KEY, SIGNING WITH IT
// ──────────────────────────────────────────────────────────────────────
const ES256 = -7;
const RS256 = -257;
const NUMBER_BYTES = 32;

const newNumber = () => crypto.getRandomValues(new Uint8Array(NUMBER_BYTES));

// A new key takes the place of the old one that carries the same name. The name is this phone's own: two phones that share one Apple account
// see each other's keys, and must not take each other's place.
function nameOfThisPhone() {
  const name = phoneMemory.getItem(PHONE_KEY) ?? crypto.randomUUID();
  phoneMemory.setItem(PHONE_KEY, name);
  return new TextEncoder().encode(name);
}

// Makes his key on this phone, after it checks his face or finger. → what the database keeps (save_passkey), and `id` for keepPasskey()
export async function makePasskey(account) {
  const isApple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
  const user = { id: nameOfThisPhone(), name: account.username, displayName: account.name };
  const made = await askPhone(() => navigator.credentials.create({ publicKey: {
    rp: { name: appName(), id: location.hostname },
    user,
    challenge: newNumber(),   // nobody asks for it back: he is signed in
    pubKeyCredParams: [{ type: 'public-key', alg: ES256 }, { type: 'public-key', alg: RS256 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
  } }), isApple ? NOT_MADE_ON_APPLE : NOT_MADE_TEXT);
  const publicKey = made.response.getPublicKey?.() ?? null;   // an old browser can't tell it
  if (publicKey === null) {
    throw new ActionError(CANNOT_TEXT);
  }
  return { id: made.id, publicKey: textOf(publicKey), algorithm: made.response.getPublicKeyAlgorithm(), origin: location.origin };
}

// Asks the phone to check him and to sign this number with its key. → what the login server function reads
export async function signWithPasskey(number) {
  const signed = await askPhone(() => navigator.credentials.get({ publicKey: {
    challenge: bytesOf(number),
    rpId: location.hostname,
    userVerification: 'required',
    allowCredentials: [{ type: 'public-key', id: bytesOf(keptPasskey().id), transports: ['internal'] }],
  } }), NOT_RECOGNIZED_TEXT);
  const { clientDataJSON, authenticatorData, signature } = signed.response;
  return {
    credential_id: signed.id, client_data: textOf(clientDataJSON), authenticator_data: textOf(authenticatorData), signature: textOf(signature),
  };
}

// Only the phone's check, for the locked screen: it works without internet. It fails when the phone does not recognize him.
export async function recognizeHim() {
  await signWithPasskey(textOf(newNumber()));
}

// ════════════════════════════ END OF FILE ════════════════════════════
