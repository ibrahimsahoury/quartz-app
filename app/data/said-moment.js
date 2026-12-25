// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/said-moment.js — what a save says of the page it comes from: the moment of what stands in that page.
//
//  The database refuses a save whose moment is from before the last restore or clearing (connection.js, MOMENT_HEADER ·
//  supabase/migrations/…162600_before_any_restore.sql). So a save must never say a moment that is NEWER than what he looks at; an older
//  one only costs him one refusal, after which the page is read anew.
//  ! While a window is open (hold … release), a save says the moment of when the first window opened: a window shows what it read then,
//    and a comparison of the page that ends under it must not make its save newer than that. What such a comparison found is kept
//    aside in the reading (later, laterOf: the hold it ended under) and counts once that hold is over: after a refusal the page is
//    compared at once, under his window, so the window that he opens next is from after it.
//  ! What is put into a page under a window may be OLDER than that moment: answers that the phone kept from before a restore. Then the
//    save says the moment of those answers (olderOf): never a newer one than what stands in the page, window or no window.
//  ! A comparison that ends under a window counts AT ONCE when the server has made no restore since that window opened (compared):
//    then nothing in the window is older, to the database, than what the comparison found. How many restores the server had made when
//    a window opened is known from the last moment it told, and from its refusals: it refuses a save that said fewer (refusedAfter).
//    e.g. refused under window 1, which he closes; window 2 opens before the page was compared, on a slow line: the comparison ends
//    under window 2, and its save is taken. Without this it said the refused moment again.
//  ! A save that he sends while such a comparison is still on its way waits for it, and for the next one when that one ended with the
//    page refused still (untilCompared).
//  ! What stands in the page is from before a restore as soon as the server has told of a later one (isFromBeforeRestore): then every save
//    from it is refused. The pages know it too: no tap on such a page opens a window before it was compared (ui/pages.js, isSure). So what
//    is said above of window 2 is for one that comes by itself, e.g. a notice of the program.
// ══════════════════════════════════════════════════════════════════════
import { BEFORE_RESTORE } from './errors.js';

const MOST_WAITS = 2;   // for how many comparisons one save waits (untilCompared)
const afterThisTurn = () => new Promise((resolve) => { setTimeout(resolve); });

// → the newest moment at which all of `used` were surely true (used: as in memory.js, isOther). Before any comparison said one: the moment
// that was known when the first of them was asked, which is older than all of them. undefined: nothing was read.
export function momentOf(used) {
  const answers = [...used.values()].map(({ answer }) => answer);
  const [first = new Set(), ...others] = answers.map(({ trueAt }) => trueAt);
  const together = [...first].filter((one) => others.every((moments) => moments.has(one))).at(-1);
  const askedFirst = answers.reduce((oldest, answer) => (oldest === undefined || answer.step < oldest.step ? answer : oldest), undefined);
  return together ?? askedFirst?.moment ?? undefined;
}

// → how many restores and clearings the database had made at this moment: the number in front of it (public.moment_now() tells
// <restores>/<saves>; until part 93 of the database: <restores>/<snapshot>). NaN: no moment, or one of another form
function restoresAt(moment) {
  const front = /^(\d+)\//.exec(moment ?? '');
  return front === null ? Number.NaN : Number(front[1]);
}

// → the larger of two numbers of restores. One that is not known (NaN) does not count; NaN: neither is known
function moreOf(one, other) {
  if (Number.isNaN(one)) {
    return other;
  }
  return Number.isNaN(other) ? one : Math.max(one, other);
}

// own: the moment of a reading · ofTheWindow: what a save says while the window is open. → the one that a save may say when it must be
// newer than neither: `own` when it is from before a restore that the other one is after. The number of restores is all that the
// database compares, so two moments of the same restore are one to it, and `ofTheWindow` stays; none at all there: `own`.
function olderOf(own, ofTheWindow) {
  return restoresAt(own) < restoresAt(ofTheWindow) ? own : ofTheWindow ?? own;
}

// knownMoment(): the last moment that the server told, or null. A reading (memory.js, readingOf) carries `said`, and `later` with `laterOf`.
export function createSaidMoments(knownMoment) {
  const inPlace = new WeakMap();   // the connection of a page (every page has its own) → the reading that stands in it
  // while a window is open: { moment: the last one known when the first one opened, number: which hold it is,
  //                           restores: how many restores the server was known to have made by then (NaN: not known) }
  let held = null;
  let holds = 0;
  let refusedAfter = Number.NaN;   // the database refused a save that said so many restores: it has made more

  // → how many restores the server has made, as far as it has told: by its last moment, and by what it refused
  const knownRestores = () => moreOf(restoresAt(knownMoment()), refusedAfter + 1);

  const hold    = () => { held ??= { moment: knownMoment() ?? undefined, number: holds += 1, restores: knownRestores() }; };
  const release = () => { held = null; };

  // → what this reading says now: what a comparison found under a window counts from the moment on that the window's hold is over
  function saidBy(reading) {
    if (reading.later !== undefined && reading.laterOf !== held?.number) {
      Object.assign(reading, { said: reading.later, later: undefined });
    }
    return reading.said;
  }

  // → does this reading say a moment from before a restore that the server has told of since? The database refuses every save that says it,
  // until a comparison or a new reading brings another moment. ! Also a reading that came after the refusal: when the server answered the
  // same as before, it says the moment at which that was known to be true.
  const isFromBeforeRestore = (reading) => restoresAt(saidBy(reading)) < knownRestores();

  // → what a save through this page's connection says now. undefined: nothing stands in the page
  function saidThrough(connection) {
    const reading = inPlace.get(connection);
    return reading === undefined ? undefined : saidBy(reading);
  }

  // A comparison found that what stands in the page is still true at `moment`. Under a window that counts at once only when the server
  // has made no restore since the window opened; else once the hold is over (saidBy).
  function compared(reading, moment) {
    if (held === null || restoresAt(moment) === held.restores) {
      Object.assign(reading, { said: moment, later: undefined });
    } else {
      Object.assign(reading, { later: moment, laterOf: held.number });
    }
  }

  // → the comparison that a save through this page's connection waits for: the one that is on its way while the database would refuse
  // what the page says. undefined: none, or the page says something that is not known to be refused
  function awaitedThrough(connection) {
    const reading = inPlace.get(connection);
    return reading !== undefined && isFromBeforeRestore(reading) ? reading.comparing : undefined;
  }

  // After a refusal the page is compared at once (ui/pages.js; `comparing` in the reading is that comparison's promise, memory.js). A save
  // that he sends before it has ended waits here: sent at once it would say the refused moment again, and be refused for nothing.
  // ! It looks again after the wait: that comparison may have begun BEFORE the refusal and been answered from before the restore. Then the
  //   page is refused still, and pages.js starts the one for the refusal in the same turn as the first one ends: it waits for that one too.
  // ! Never for a third (MOST_WAITS): the second began after the refusal, so what it left refused stays so, e.g. his window is still open.
  async function untilCompared(connection) {
    for (let waits = 0; waits < MOST_WAITS && awaitedThrough(connection) !== undefined; waits += 1) {
      await awaitedThrough(connection).catch(() => {});   // its failure is told where it is waited for (ui/pages.js)
      await afterThisTurn();
    }
  }

  // Sends a save through this page's connection: send(moment), with `own` when the saved thing keeps a moment of its own, else with what
  // the page says (untilCompared). → what send() gives
  async function sendThrough(connection, send, own) {
    if (own === undefined) {
      await untilCompared(connection);
    }
    const moment = own ?? saidThrough(connection);
    try {
      return await send(moment);
    } catch (error) {
      if (error.reason === BEFORE_RESTORE) {
        refusedAfter = moreOf(refusedAfter, restoresAt(moment));
      }
      throw error;
    }
  }

  // A reading is put into the page of this connection. before: the reading that stood there, or null.
  // Under a window the page goes on saying what the window was opened on: what the page said then, or the hold's moment when nothing
  // stood in it. The reading's own moment counts once the hold is over; at once only when it is the older one (olderOf).
  // ! What the page said then: with what a comparison found under an EARLIER window (saidBy). e.g. refused after a restore and compared
  //   under window 1, window 1 closed, window 2 opened: a reading under window 2 must not bring back the moment of before the restore.
  function taken(connection, reading, before) {
    if (held !== null) {
      const ofTheWindow = before === null ? held.moment : saidBy(before);
      Object.assign(reading, { said: olderOf(reading.said, ofTheWindow), later: reading.said, laterOf: held.number });
    }
    inPlace.set(connection, reading);
  }

  return { hold, release, saidThrough, sendThrough, compared, taken, isFromBeforeRestore };
}

// ════════════════════════════ END OF FILE ════════════════════════════
