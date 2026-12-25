// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/look.js — the look of the app on this phone: which name and picture it has (look-names.js), and until when it is held for it.
//
//  A phone gets one before anybody signs in on it, because that is when the app is installed (app/entry.js). Whoever signs in may change it:
//  the owner always has QUARTZ, and an employee the look that he has already (app/main.js).
//  ! QUARTZ shows only where the owner signed in. The address of a page proves nothing: he may send his own to an employee.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. ON THIS PHONE
//    2. WHOSE IS IT
// ══════════════════════════════════════════════════════════════════════
import { LOOK_NAMES, OWNER_LOOK } from './look-names.js';
import { phoneMemory } from './phone-memory.js';
import { HOME, LOGIN_COPY } from './program.js';

// ──────────────────────────────────────────────────────────────────────
//  1. ON THIS PHONE
// ──────────────────────────────────────────────────────────────────────
const LOOK_KEY  = 'quartz.look';
const LOOK_NOTE = `${HOME}look`;   // the same for shell/service-worker.js, which can't read localStorage

// → { look, heldUntil, isHis }, or null on a new phone. heldUntil: until then nobody else can get it; null: nobody knows. isHis: the owner signed
// in here
export const keptLook = () => JSON.parse(phoneMemory.getItem(LOOK_KEY));

// The icon on this phone is not his any more (migration …4700_looks_stay.sql): from the link he gets another one.
export const forgetLook = () => phoneMemory.removeItem(LOOK_KEY);

// What the app is called on this phone
export const appName = () => LOOK_NAMES[keptLook()?.look] ?? 'البرنامج';

// A file of a look, or its page. e.g. lookFile('7', ICON), lookFile('7')
export const ICON = 'icon-192.png';
export const lookFile = (look, fileName = '') => `${HOME}${look}/${fileName}`;

export async function keepLook({ look, heldUntil, isHis = false }) {
  phoneMemory.setItem(LOOK_KEY, JSON.stringify({ look, heldUntil, isHis }));
  const copies = await caches.open(LOGIN_COPY);
  await copies.put(LOOK_NOTE, new Response(look)).catch(console.error);   // a full phone: its notifications show the picture before it
  // the page that the app opens, and its picture, for a day without internet
  for (const address of [lookFile(look), lookFile(look, ICON)]) {
    if (await copies.match(address, { ignoreSearch: true }) === undefined) {   // shell/service-worker.js keeps the page under its hash
      await copies.add(address).catch(() => null);   // null: no internet now, so it comes another time
    }
  }
}

// ──────────────────────────────────────────────────────────────────────
//  2. WHOSE IS IT
// ──────────────────────────────────────────────────────────────────────
const OWNERS_OWN = { look: OWNER_LOOK, heldUntil: null, isHis: true };

// May a page of the browser show this look without asking the server? One of the fifteen may be somebody else's by now, and QUARTZ needs the
// owner's mark.
export const mayShow = ({ look, heldUntil, isHis }) => (look === OWNER_LOOK ? isHis === true : Date.now() < Date.parse(heldUntil));

// The look of the icon that the app is open from. An icon can't change, so an employee signs in only from one that is his (check_login()).
// undefined in a browser, and on the owner's icon
export function lookOfIcon(isIcon) {
  const look = keptLook()?.look;
  return isIcon && look !== OWNER_LOOK ? look : undefined;
}

// The look of whoever signed in here. isIcon: the program is open from its icon, and an icon can't change.
// → as keptLook(), or null: the phone goes on with the one it has
export async function askForLook(connection, account, isIcon) {
  if (account.is_owner) {
    return OWNERS_OWN;
  }
  const shown = keptLook()?.look ?? OWNER_LOOK;
  const his = await connection.runAction('keep_look', { shown_look: shown === OWNER_LOOK ? null : Number(shown), is_icon: isIcon });
  return his === null ? null : { look: String(his.look), heldUntil: his.held_until };
}

// ════════════════════════════ END OF FILE ════════════════════════════
