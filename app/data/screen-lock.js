// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/screen-lock.js — what the phone keeps for the locked screen: when he left the program, and how to know his PIN again.
//
//  ! The lock keeps out whoever picks up the phone. The database never trusts it: there the session decides.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. HIS PIN
//    2. WHEN HE LEFT
// ══════════════════════════════════════════════════════════════════════
const PIN_KEY     = 'quartz.pin-check';
const LEAVING_KEY = 'quartz.left-at';

// ──────────────────────────────────────────────────────────────────────
//  1. HIS PIN
// ──────────────────────────────────────────────────────────────────────
// Not the PIN is kept, but what comes out of mixing it many times with a random text, from the moment he signs in until he signs out. So a
// driver opens his screen where there is no internet.
const ROUNDS     = 600_000;
const SALT_BYTES = 16;
const MIXED_BITS = 256;

async function mix(pin, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(salt), iterations: ROUNDS }, key, MIXED_BITS);
  return [...new Uint8Array(bits)].join(' ');
}

export async function rememberPin(storage, pin) {
  const salt = [...crypto.getRandomValues(new Uint8Array(SALT_BYTES))];
  storage.setItem(PIN_KEY, JSON.stringify({ salt, mixed: await mix(pin, salt) }));
}

// Whoever signed in with his finger typed no PIN on this phone.
export const knowsPin = (storage) => storage.getItem(PIN_KEY) !== null;

export async function isHisPin(storage, pin) {
  const kept = JSON.parse(storage.getItem(PIN_KEY));
  return kept !== null && await mix(pin, kept.salt) === kept.mixed;
}

// ──────────────────────────────────────────────────────────────────────
//  2. WHEN HE LEFT
// ──────────────────────────────────────────────────────────────────────
const LONGEST_AWAY_MS = 5 * 60 * 1000;   // SPEC.md: the screen locks after 5 minutes away

// Kept in the phone's storage, so the lock holds when the program is closed and opened again: { at: a moment, wrongTries }
const readLeaving = (storage) => JSON.parse(storage.getItem(LEAVING_KEY));
const keepLeaving = (storage, leaving) => storage.setItem(LEAVING_KEY, JSON.stringify(leaving));

export const rememberLeaving = (storage) => keepLeaving(storage, { at: Date.now(), wrongTries: 0 });
export const forgetLeaving = (storage) => storage.removeItem(LEAVING_KEY);

export function wasAwayForLong(storage) {
  const leaving = readLeaving(storage);
  if (leaving === null) {
    return false;
  }
  const awayMs = Date.now() - leaving.at;
  const wasClockSetBack = awayMs < 0;
  return wasClockSetBack || awayMs >= LONGEST_AWAY_MS;
}

// → how many times a wrong PIN was typed since he left
export function countWrongTry(storage) {
  const leaving = readLeaving(storage);
  leaving.wrongTries += 1;
  keepLeaving(storage, leaving);
  return leaving.wrongTries;
}

// Whoever signs in or out begins anew.
export function forgetLock(storage) {
  storage.removeItem(PIN_KEY);
  forgetLeaving(storage);
}

// ════════════════════════════ END OF FILE ════════════════════════════
