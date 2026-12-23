// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/look.js — the look of the app on this phone: which name and picture it has (look-names.js), and until when it is held for it.
//
//  A phone gets one before anybody signs in on it, because that is when the app is installed (app/entry.js). Whoever signs in may change it:
//  the owner always has QUARTZ, and an employee the look that he has already (app/main.js).
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. ON THIS PHONE
//    2. WHOSE IS IT
// ══════════════════════════════════════════════════════════════════════
import { LOOK_NAMES, OWNER_LOOK } from './look-names.js';
import { HOME, LOGIN_COPY } from './program.js';

// ──────────────────────────────────────────────────────────────────────
//  1. ON THIS PHONE
// ──────────────────────────────────────────────────────────────────────
const LOOK_KEY  = 'quartz.look';
const LOOK_NOTE = `${HOME}look`;   // the same for shell/service-worker.js, which can't read localStorage

// → { look, heldUntil }, or null on a new phone. heldUntil: null when nobody else can get it
export const keptLook = () => JSON.parse(localStorage.getItem(LOOK_KEY));

// The database holds a look for a phone for some days (migration …4200_app_looks.sql). After them somebody else may have it.
export const isStillHeld = ({ heldUntil }) => heldUntil === null || Date.now() < Date.parse(heldUntil);

// What the app is called on this phone
export const appName = () => LOOK_NAMES[keptLook()?.look] ?? 'البرنامج';

// A file of a look, or its page. e.g. lookFile('7', ICON), lookFile('7')
export const ICON = 'icon-192.png';
export const lookFile = (look, fileName = '') => `${HOME}${look}/${fileName}`;

export async function keepLook({ look, heldUntil }) {
  localStorage.setItem(LOOK_KEY, JSON.stringify({ look, heldUntil }));
  const copies = await caches.open(LOGIN_COPY);
  await copies.put(LOOK_NOTE, new Response(look));
  // the page that the app opens, and its picture, for a day without internet
  for (const address of [lookFile(look), lookFile(look, ICON)]) {
    if (await copies.match(address) === undefined) {
      await copies.add(address).catch(() => null);   // null: no internet now, so it comes another time
    }
  }
}

// ──────────────────────────────────────────────────────────────────────
//  2. WHOSE IS IT
// ──────────────────────────────────────────────────────────────────────
export const OWNERS_OWN = { look: OWNER_LOOK, heldUntil: null };

// The look of whoever signed in here. isIcon: the program is open from its icon, and an icon can't change.
// → { look, heldUntil }, or null: the phone goes on with the one it has
export async function askForLook(connection, account, isIcon) {
  if (account.is_owner) {
    return OWNERS_OWN;
  }
  const shown = keptLook()?.look ?? OWNER_LOOK;
  const his = await connection.runAction('keep_look', { shown_look: shown === OWNER_LOOK ? null : Number(shown), is_icon: isIcon });
  return his === null ? null : { look: String(his.look), heldUntil: his.held_until };
}

// ════════════════════════════ END OF FILE ════════════════════════════
