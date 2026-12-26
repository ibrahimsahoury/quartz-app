// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/hand-over.js — what the login page has just asked the server, for the program that it opens in its place: who is signed in, and
//  the server's moment (memory.js). So the program does not ask, and nobody waits, for the same answer once more before his first page.
//  ! It opens nothing by itself: the server decides again on every question, and the account is asked for with every page, the first one too
//  (main.js, checkAccount).
//  ! The login page may be the one of the release before (shell/service-worker.js): another shape of what is written here needs another key.
// ══════════════════════════════════════════════════════════════════════
import { isYoung } from './age.js';

const HAND_KEY   = 'quartz.hand-over';
const LONGEST_MS = 10 * 1000;   // older after a download or on a slow line: then the program asks for itself

// told: connection.readAccountNow()'s answer · askedAt: by the phone's clock · its: the mark of the session that it is about (session.js)
export function handOver({ account, moment }, askedAt, its) {
  try {
    sessionStorage.setItem(HAND_KEY, JSON.stringify({ account, moment, askedAt, its }));
  } catch (error) {
    console.error(error);   // no room for it: the program asks for itself
  }
}

// its: the mark of the session that the phone keeps now. → { account, moment }, once, or null when the program has to ask
export function takeHandOver(its) {
  const told = JSON.parse(sessionStorage.getItem(HAND_KEY));
  sessionStorage.removeItem(HAND_KEY);
  const isOfNow = told !== null && told.its === its && isYoung(told.askedAt, LONGEST_MS);
  return isOfNow && told.moment !== null ? { account: told.account, moment: told.moment } : null;
}

// ════════════════════════════ END OF FILE ════════════════════════════
